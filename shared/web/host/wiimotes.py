#!/usr/bin/env python3
"""Wii Remotes -> JSON lines on stdout, for play.mjs (GET /__wiimotes). Standard library only.

Chromium's own gamepad API shows a Wii Remote as 7 buttons: no d-pad, no motion. The kernel (hid-wiimote)
has everything, as separate input devices per remote; this reads them and prints one line per change:

  {"id": "...", "buttons": ["a", "up"], "accel": [x, y, z], "gyro": [x, y, z], "nunchuk": {"x": 0, "y": 0, "accel": [..]}}
  {"id": "...", "gone": true}

accel, gyro (Motion Plus) and nunchuk are null when that part is missing. Values are the kernel's raw ones.
The buttons are grabbed: otherwise the d-pad types arrow keys into the desktop and the game. The infrared
camera is left off. Ends when stdin closes, so it cannot outlive the game.
"""
import fcntl
import glob
import json
import os
import select
import struct
import sys
import time

NAME = "Nintendo Wii Remote"
PARTS = {"": "buttons", "Accelerometer": "accel", "Motion Plus": "gyro", "Nunchuk": "nunchuk"}
KEYS = {103: "up", 108: "down", 105: "left", 106: "right", 0x130: "a", 0x131: "b", 0x101: "1", 0x102: "2",
        0x197: "plus", 0x19C: "minus", 0x13C: "home", 0x132: "c", 0x135: "z"}
EVIOCGRAB = 0x40044590
EVENT = struct.Struct("@llHHi")
EV_KEY, EV_ABS = 1, 3
RX, HAT0X, HAT0Y = 3, 0x10, 0x11
RESCAN, FASTEST = 1.0, 0.008  # seconds


def scan():
    """{event node: (remote, part)} of every remote connected now."""
    found = {}
    for path in glob.glob("/sys/class/input/event*"):
        try:
            with open(path + "/device/name") as f:
                name = f.read().strip()
        except OSError:
            continue
        part = PARTS.get(name[len(NAME):].strip()) if name.startswith(NAME) else None
        if part:
            # .../<the remote>/input/inputN
            found[os.path.basename(path)] = (os.path.dirname(os.path.dirname(os.path.realpath(path + "/device"))), part)
    return found


class Remote:
    def __init__(self):
        self.down, self.parts, self.changed = set(), {}, True

    def plug(self, part):
        self.parts[part] = {"x": 0, "y": 0, "accel": [0, 0, 0]} if part == "nunchuk" else [0, 0, 0]
        self.changed = True

    def unplug(self, part):
        self.parts.pop(part, None)
        self.down -= {"c", "z"} if part == "nunchuk" else set()
        self.changed = True

    def event(self, part, kind, code, value):
        if kind == EV_KEY and code in KEYS and value != 2:
            (self.down.add if value else self.down.discard)(KEYS[code])
        elif kind == EV_ABS and RX <= code <= RX + 2:
            axes = self.parts[part]
            (axes["accel"] if part == "nunchuk" else axes)[code - RX] = value
        elif kind == EV_ABS and part == "nunchuk" and code in (HAT0X, HAT0Y):
            self.parts[part]["x" if code == HAT0X else "y"] = value
        else:
            return
        self.changed = True

    def state(self):
        return {"buttons": sorted(self.down), **{p: self.parts.get(p) for p in ("accel", "gyro", "nunchuk")}}


def say(line):
    print(json.dumps(line, separators=(",", ":")), flush=True)


def main():
    remotes, nodes = {}, {}  # path -> Remote; fd -> (event node, path, part)
    next_scan = 0

    def close(fd):
        _, path, part = nodes.pop(fd)
        os.close(fd)
        remotes[path].unplug(part)
        if part == "buttons" or not any(p == path for _, p, _ in nodes.values()):
            for other in [f for f, (_, p, _) in nodes.items() if p == path]:
                nodes.pop(other)
                os.close(other)
            del remotes[path]
            say({"id": path, "gone": True})

    while True:
        now = time.monotonic()
        if now >= next_scan:
            next_scan = now + RESCAN
            known = {node for node, _, _ in nodes.values()}
            # The buttons first: a remote exists once they do.
            for node, (path, part) in sorted(scan().items(), key=lambda i: i[1][1] != "buttons"):
                if node in known or (part != "buttons" and path not in remotes):
                    continue
                try:
                    fd = os.open(f"/dev/input/{node}", os.O_RDONLY | os.O_NONBLOCK)
                except OSError as e:
                    print(f"wiimotes: {node}: {e.strerror}", file=sys.stderr, flush=True)
                    continue
                if part == "buttons":
                    try:
                        fcntl.ioctl(fd, EVIOCGRAB, 1)
                    except OSError:  # another program has it: that one is playing
                        os.close(fd)
                        continue
                    remotes[path] = Remote()
                else:
                    remotes[path].plug(part)
                nodes[fd] = (node, path, part)
        ready, _, _ = select.select([0, *nodes], [], [], RESCAN)
        for fd in ready:
            if fd == 0:
                if not os.read(0, 64):
                    return
                continue
            if fd not in nodes:
                continue
            _, path, part = nodes[fd]
            try:
                data = os.read(fd, EVENT.size * 64)
            except BlockingIOError:
                continue
            except OSError:  # unplugged
                close(fd)
                continue
            for _, _, kind, code, value in EVENT.iter_unpack(data):
                remotes[path].event(part, kind, code, value)
        for path, remote in remotes.items():
            if remote.changed:
                remote.changed = False
                say({"id": path, **remote.state()})
        time.sleep(FASTEST)  # several devices report together: one line for all of them


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, BrokenPipeError):
        pass
