#!/usr/bin/env python3
"""A virtual Wii Remote for tests, split into input devices as the kernel's hid-wiimote does it.

  python3 fake-wiimote.py [SECONDS]     sways (tilt and turn) and taps A once a second

Needs write access to /dev/uinput. The d-pad is never pressed: until something grabs the device, it types
arrow keys into the desktop.
"""
import fcntl
import math
import os
import struct
import sys
import time

import vpads as v

NAME = "Nintendo Wii Remote"
KEYS = [103, 105, 106, 108, 0x101, 0x102, 0x130, 0x131, 0x13C, 0x197, 0x19C]


def device(name, keys=(), reach=0):
    fd = os.open("/dev/uinput", os.O_WRONLY | os.O_NONBLOCK)
    if keys:
        fcntl.ioctl(fd, v.UI_SET_EVBIT, v.EV_KEY)
    for key in keys:
        fcntl.ioctl(fd, v.UI_SET_KEYBIT, key)
    if reach:
        fcntl.ioctl(fd, v.UI_SET_EVBIT, v.EV_ABS)
        for axis in (v.RX, v.RY, v.RZ):
            fcntl.ioctl(fd, v.UI_SET_ABSBIT, axis)
            fcntl.ioctl(fd, v.UI_ABS_SETUP, struct.pack("<H2x6i", axis, 0, -reach, reach, 2, 4, 0))
    fcntl.ioctl(fd, v.UI_DEV_SETUP, struct.pack("<4H80sI", 5, 0x057E, 0x0306, 0x8600, name.encode(), 0))
    fcntl.ioctl(fd, v.UI_DEV_CREATE)
    return fd


def emit(fd, *events):
    for kind, code, value in [*events, (v.EV_SYN, 0, 0)]:
        os.write(fd, struct.pack("@llHHi", 0, 0, kind, code, value))


buttons = device(NAME, KEYS)
accel = device(NAME + " Accelerometer", reach=500)
gyro = device(NAME + " Motion Plus", reach=16000)
time.sleep(1)
for i in range(int(float(sys.argv[1] if sys.argv[1:] else 10) * 50)):
    emit(accel, (v.EV_ABS, v.RX, round(100 * math.sin(i / 8))), (v.EV_ABS, v.RZ, round(100 * math.cos(i / 8))))
    emit(gyro, (v.EV_ABS, v.RY, round(5000 * math.cos(i / 8))))
    if i % 25 == 0:
        emit(buttons, (v.EV_KEY, 0x130, i // 25 % 2))
    time.sleep(0.02)
