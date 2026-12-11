"""Screenshot a local page with macOS's own WebKit (WKWebView), offscreen.

usage: snap.py URL OUT.png [--width 1360] [--height 900] [--js "script"] [--wait-js "condition"] [--full]
"""
import argparse
import time

from AppKit import NSAppearance, NSApplication, NSBackingStoreBuffered, NSBitmapImageRep, NSPNGFileType, NSWindow
from Foundation import NSDate, NSMakeRect, NSRunLoop, NSURL, NSURLRequest
from WebKit import WKSnapshotConfiguration, WKWebView, WKWebViewConfiguration


def spin(seconds: float) -> None:
    NSRunLoop.currentRunLoop().runUntilDate_(NSDate.dateWithTimeIntervalSinceNow_(seconds))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("url")
    parser.add_argument("out")
    parser.add_argument("--width", type=int, default=1360)
    parser.add_argument("--height", type=int, default=900)
    parser.add_argument("--js", action="append", default=[])
    parser.add_argument("--wait-js", default="document.readyState === 'complete'")
    parser.add_argument("--timeout", type=float, default=40)
    parser.add_argument("--full", action="store_true")
    parser.add_argument("--dark", action="store_true")
    parser.add_argument("--ready-js", default="")
    args = parser.parse_args()

    NSApplication.sharedApplication()
    config = WKWebViewConfiguration.alloc().init()
    frame = NSMakeRect(0, 0, args.width, args.height)
    view = WKWebView.alloc().initWithFrame_configuration_(frame, config)
    window = NSWindow.alloc().initWithContentRect_styleMask_backing_defer_(
        NSMakeRect(-10000, -10000, args.width, args.height), 0, NSBackingStoreBuffered, False)
    view.setAppearance_(NSAppearance.appearanceNamed_("NSAppearanceNameDarkAqua" if args.dark else "NSAppearanceNameAqua"))
    window.setContentView_(view)
    window.orderBack_(None)
    view.loadRequest_(NSURLRequest.requestWithURL_(NSURL.URLWithString_(args.url)))

    def run_js(script: str):
        box = {}
        view.evaluateJavaScript_completionHandler_(script, lambda result, error: box.update(result=result, error=error))
        deadline = time.time() + 10
        while "result" not in box and time.time() < deadline:
            spin(0.05)
        return box.get("result"), box.get("error")

    def wait_for(condition: str) -> bool:
        deadline = time.time() + args.timeout
        while time.time() < deadline:
            result, _ = run_js(f"Boolean({condition})")
            if result:
                return True
            spin(0.2)
        return False

    # right after loadRequest the view still shows about:blank, which is already "complete"
    ready = "location.protocol.startsWith('http') && document.readyState === 'complete'"
    if args.ready_js:
        ready += f" && ({args.ready_js})"
    if not wait_for(args.wait_js if not args.js else ready):
        print("timeout waiting for load")
    for script in args.js:
        result, error = run_js(script)
        if error:
            print("js error:", error)
        spin(0.3)
    if args.js and not wait_for(args.wait_js):
        print("timeout waiting for", args.wait_js)
    spin(1.0)  # images and layout settle

    if args.full:
        height, _ = run_js("document.documentElement.scrollHeight")
        if height:
            height = min(int(height), 6000)
            window.setContentSize_((args.width, height))
            view.setFrame_(NSMakeRect(0, 0, args.width, height))
            spin(0.5)
    # lazy images load once they are in the (now taller) viewport
    images_done = "Array.from(document.images).every(i => i.complete)"
    deadline = time.time() + 12
    while time.time() < deadline:
        done, _ = run_js(images_done)
        if done:
            break
        spin(0.2)
    spin(0.8)

    box = {}
    snapshot = WKSnapshotConfiguration.alloc().init()
    view.takeSnapshotWithConfiguration_completionHandler_(snapshot, lambda image, error: box.update(image=image, error=error))
    deadline = time.time() + 15
    while "image" not in box and time.time() < deadline:
        spin(0.05)
    image = box.get("image")
    if image is None:
        print("snapshot failed:", box.get("error"))
        return
    rep = NSBitmapImageRep.imageRepWithData_(image.TIFFRepresentation())
    rep.representationUsingType_properties_(NSPNGFileType, {}).writeToFile_atomically_(args.out, True)
    print("saved", args.out)


if __name__ == "__main__":
    main()
