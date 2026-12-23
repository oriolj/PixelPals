/* Test shim (LD_PRELOAD into Chromium): gives every uinput pad its own parent.
 *
 * Chromium treats joystick nodes as ONE gamepad when their sysfs path is the
 * same up to "input". Real pads differ there (.../usb1/1-2/1-2:1.0/input/input50),
 * but every uinput device is /sys/devices/virtual/input/inputN, so of several
 * virtual pads only the last one works. Here inputN is reported as
 * /sys/devices/virtual/padN/input/inputN, the shape real hardware has. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdio.h>
#include <string.h>

#define VIRTUAL "/sys/devices/virtual/input/input"

const char *udev_device_get_syspath(void *dev) {
  static const char *(*real)(void *);
  static __thread char out[4][512]; /* callers may hold the previous result */
  static __thread unsigned turn;
  if (!real) *(void **)&real = dlsym(RTLD_NEXT, "udev_device_get_syspath");
  const char *path = real ? real(dev) : NULL;
  if (!path || strncmp(path, VIRTUAL, strlen(VIRTUAL))) return path;
  const char *n = path + strlen(VIRTUAL);
  char *to = out[turn++ % 4];
  snprintf(to, sizeof out[0], "/sys/devices/virtual/pad%.*s/input/input%s", (int)strcspn(n, "/"), n, n);
  return to;
}
