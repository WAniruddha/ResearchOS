"""Find the centre of one visible file row in the isolated native chooser test."""
import os
import sys
import time

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi, GLib


def children(widget):
    for index in range(widget.get_child_count()):
        child = widget.get_child_at_index(index)
        if child is not None:
            yield child


def row_position(filename):
    for application in children(Atspi.get_desktop(0)):
        for window in children(application):
            if window.get_name() != "Import PDF":
                continue
            queue = [window]
            while queue:
                item = queue.pop()
                if item.get_name() == filename and item.get_state_set().contains(Atspi.StateType.SHOWING):
                    bounds = item.get_extents(Atspi.CoordType.SCREEN)
                    if bounds.width > 0 and bounds.height > 0:
                        return bounds.x + bounds.width // 2, bounds.y + bounds.height // 2
                queue.extend(children(item))
    return None


if os.environ.get("RESEARCHOS_NATIVE_PICKER_TEST") != "1":
    sys.exit("Run this helper on the private native-picker test display.")
deadline = time.monotonic() + 6
while time.monotonic() < deadline:
    try:
        position = row_position(sys.argv[1])
        if position:
            print(*position)
            break
    except GLib.Error:
        pass  # A native accessibility node can disappear while the list is loading.
    time.sleep(0.1)
else:
    sys.exit("The selected synthetic file row did not appear in the native chooser.")
