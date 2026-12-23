#!/usr/bin/env python3
"""Real virtual gamepads through /dev/uinput, for testing with no hardware.

The kernel makes real /dev/input/event* and js* nodes, so Chromium, Godot and
Steam see them as plugged-in pads (the whole desktop does: keep them short
lived). Standard library only. Needs write access to /dev/uinput.

Commands come on stdin, one per line ('#' starts a comment); each answers
"ok <command>" or "error <why>" on stdout:

  create N [kind]        plug N pads; ids count up from 0. Kinds:
                           x360    Xbox 360 pad, Chromium mapping "standard" (default)
                           raw360  the same layout with an unknown id, mapping ""
                           dinput  generic 12-button DirectInput pad, mapping ""
  press ID BUTTON...     a b x y lb rb lt rt back start guide ls rs up down left right
  release ID [BUTTON...] no buttons = let go of everything
  tap ID BUTTON... [S]   press, wait S seconds (0.08), release
  hold ID BUTTON... S    the same with the time required
  stick ID X Y [right]   -1..1, y down is +
  trigger ID lt|rt V     0..1, analog (press ID rt = all the way)
  sleep S
  destroy ID             unplug
  quit                   (also end of input, Ctrl+C, SIGTERM): unplug everything

Example: printf 'create 3\\nsleep 1\\ntap 0 a\\nsleep 5\\n' | python3 vpads.py
"""
import fcntl
import os
import signal
import struct
import sys
import time

UI_DEV_CREATE, UI_DEV_DESTROY = 0x5501, 0x5502
UI_SET_EVBIT, UI_SET_KEYBIT, UI_SET_ABSBIT = 0x40045564, 0x40045565, 0x40045567
UI_DEV_SETUP, UI_ABS_SETUP = 0x405C5503, 0x401C5504
EV_SYN, EV_KEY, EV_ABS = 0, 1, 3
X, Y, Z, RX, RY, RZ, HAT0X, HAT0Y = 0, 1, 2, 3, 4, 5, 0x10, 0x11
STICK, TRIGGER, BYTE, HAT = (-32768, 32767, 16, 128), (0, 255, 0, 0), (0, 255, 0, 15), (-1, 1, 0, 0)

XPAD = {
    "keys": dict(a=0x130, b=0x131, x=0x133, y=0x134, lb=0x136, rb=0x137,
                 back=0x13A, start=0x13B, guide=0x13C, ls=0x13D, rs=0x13E),
    "abs": {X: STICK, Y: STICK, Z: TRIGGER, RX: STICK, RY: STICK, RZ: TRIGGER, HAT0X: HAT, HAT0Y: HAT},
    "right": (RX, RY), "triggers": dict(lt=Z, rt=RZ),
}
# Numbered buttons 1-12 in the usual order: X A B Y LB RB LT RT Back Start LS RS.
DINPUT = {
    "keys": {n: 0x120 + i for i, n in enumerate("x a b y lb rb lt rt back start ls rs".split())},
    "abs": {X: BYTE, Y: BYTE, Z: BYTE, RZ: BYTE, HAT0X: HAT, HAT0Y: HAT},
    "right": (Z, RZ), "triggers": {},
}
KINDS = {
    "x360": (XPAD, 0x045E, 0x028E, 0x0114, "Microsoft X-Box 360 pad"),
    "raw360": (XPAD, 0x1209, 0xC0C1, 0x0100, "Couch Games Test Pad (raw)"),
    "dinput": (DINPUT, 0x1209, 0xC0C2, 0x0100, "Couch Games Test Pad (DInput)"),
}
DPAD = dict(left=(HAT0X, -1), right=(HAT0X, 1), up=(HAT0Y, -1), down=(HAT0Y, 1))


class Pad:
    def __init__(self, kind="x360"):
        layout, vendor, product, version, name = KINDS[kind]
        self.keys, self.abs = layout["keys"], layout["abs"]
        self.right, self.triggers = layout["right"], layout["triggers"]
        self.fd = os.open("/dev/uinput", os.O_WRONLY | os.O_NONBLOCK)
        try:
            for ev in (EV_KEY, EV_ABS):
                fcntl.ioctl(self.fd, UI_SET_EVBIT, ev)
            for code in self.keys.values():
                fcntl.ioctl(self.fd, UI_SET_KEYBIT, code)
            for code, (lo, hi, fuzz, flat) in self.abs.items():
                fcntl.ioctl(self.fd, UI_SET_ABSBIT, code)
                fcntl.ioctl(self.fd, UI_ABS_SETUP,
                            struct.pack("<H2x6i", code, self.rest(code), lo, hi, fuzz, flat, 0))
            fcntl.ioctl(self.fd, UI_DEV_SETUP,
                        struct.pack("<4H80sI", 3, vendor, product, version, name.encode(), 0))
            fcntl.ioctl(self.fd, UI_DEV_CREATE)
        except OSError:
            os.close(self.fd)
            raise

    def rest(self, code):
        return 128 if self.abs[code] is BYTE else 0

    def emit(self, events):
        now = time.time()
        sec, usec = int(now), int(now % 1 * 1e6)
        for kind, code, value in [*events, (EV_SYN, 0, 0)]:
            os.write(self.fd, struct.pack("@llHHi", sec, usec, kind, code, value))

    def button(self, names, down):
        events = []
        for n in names:
            if n in self.keys:
                events.append((EV_KEY, self.keys[n], int(down)))
            elif n in self.triggers:
                events.append((EV_ABS, self.triggers[n], 255 * down))
            elif n in DPAD:
                code, sign = DPAD[n]
                events.append((EV_ABS, code, sign * down))
            else:
                raise ValueError(f"unknown button {n}")
        self.emit(events)

    def release_all(self):
        self.emit([(EV_KEY, c, 0) for c in self.keys.values()]
                  + [(EV_ABS, c, self.rest(c)) for c in self.abs])

    def stick(self, x, y, right=False):
        events = []
        for code, v in zip(self.right if right else (X, Y), (x, y)):
            lo, hi = self.abs[code][:2]
            v = max(-1.0, min(1.0, v))
            events.append((EV_ABS, code, self.rest(code) if v == 0 else round(lo + (v + 1) / 2 * (hi - lo))))
        self.emit(events)

    def destroy(self):
        fcntl.ioctl(self.fd, UI_DEV_DESTROY)
        os.close(self.fd)


pads = {}
next_id = 0


def timed(pad, args):
    """tap/hold: buttons, then an optional number of seconds."""
    seconds = 0.08
    if len(args) > 1 and args[-1].replace(".", "", 1).isdigit():
        seconds = float(args.pop())
    pad.button(args, True)
    time.sleep(seconds)
    pad.button(args, False)


def run(words):
    global next_id
    cmd, args = words[0], words[1:]
    if cmd == "sleep":
        time.sleep(float(args[0]))
    elif cmd == "create":
        for _ in range(int(args[0]) if args else 1):
            pads[next_id] = Pad(*args[1:2])
            next_id += 1
    elif cmd in ("press", "release", "tap", "hold", "stick", "trigger", "destroy"):
        pad = pads[int(args.pop(0))]
        if cmd == "stick":
            pad.stick(float(args[0]), float(args[1]), args[2:] == ["right"])
        elif cmd == "trigger":
            pad.emit([(EV_ABS, pad.triggers[args[0]], round(255 * float(args[1])))])
        elif cmd == "destroy":
            pad.destroy()
            del pads[int(words[1])]
        elif cmd == "release" and not args:
            pad.release_all()
        elif cmd in ("tap", "hold"):
            timed(pad, args)
        else:
            pad.button(args, cmd == "press")
    else:
        raise ValueError(f"unknown command {cmd}")


def main():
    for s in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(s, lambda *_: sys.exit(0))
    try:
        for line in iter(sys.stdin.readline, ""):
            words = line.split("#")[0].split()
            if not words:
                continue
            if words[0] == "quit":
                break
            try:
                run(words)
                print("ok", *words, flush=True)
            except (ValueError, KeyError, IndexError, TypeError, OSError) as e:
                print("error", f"{type(e).__name__}: {e}", flush=True)
    except (KeyboardInterrupt, BrokenPipeError):
        pass
    finally:
        for pad in pads.values():  # the kernel also does this if we are SIGKILLed
            pad.destroy()


if __name__ == "__main__":
    if sys.argv[1:]:
        sys.exit(__doc__)
    main()
