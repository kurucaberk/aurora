#import <AppKit/AppKit.h>

// Only called on the AppKit main thread in response to an explicit open.
// Activate the process as well as the window. A key window in an inactive
// application can remain behind the app that launched the updater.
void aurora_bring_forward(NSWindow *window) {
    if (!window || ![NSThread isMainThread]) return;
    if (NSApp.hidden) [NSApp unhideWithoutActivation];
    if (window.miniaturized) [window deminiaturize:nil];
    if (@available(macOS 14.0, *)) {
        [NSApp activate];
    } else {
        [NSApp activateIgnoringOtherApps:YES];
    }
    [window makeKeyAndOrderFront:nil];
}
