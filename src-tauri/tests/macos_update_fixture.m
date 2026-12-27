// Built only in the disposable macOS runner. No network or real user data.
#import <Cocoa/Cocoa.h>
#import "../src/platform/foreground.m"

static BOOL waitForForeground(NSWindow *window) {
    NSDate *until = [NSDate dateWithTimeIntervalSinceNow:4];
    while (until.timeIntervalSinceNow > 0) {
        if (window.visible && window.keyWindow && NSApp.active &&
            NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier == NSProcessInfo.processInfo.processIdentifier) return YES;
        [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.02]];
    }
    return NO;
}
int main(int argc, const char **argv) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        [NSApp finishLaunching];
        NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 320, 180)
            styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
        aurora_bring_forward(window);
        if (!waitForForeground(window)) return 1;
        NSString *root = [[[NSBundle mainBundle].bundlePath stringByDeletingLastPathComponent]
            stringByDeletingLastPathComponent];
        NSString *cache = [root stringByAppendingPathComponent:@"Library/Caches/com.kurucaberk.aurora.updates"];
        if ([NSProcessInfo.processInfo.arguments containsObject:@"--test-cold"]) {
            [window orderOut:nil];
            aurora_bring_forward(window);
            if (!waitForForeground(window)) return 6;
            return [@"active" writeToFile:[root stringByAppendingPathComponent:@"cold-and-reopen"]
                atomically:YES encoding:NSUTF8StringEncoding error:nil] ? 0 : 7;
        }
        NSString *prefix = @"--aurora-launch=";
        for (NSString *arg in NSProcessInfo.processInfo.arguments) {
            if (![arg hasPrefix:prefix]) continue;
            NSString *token = [arg substringFromIndex:prefix.length];
            if (![token hasPrefix:@"launch."] || token.length != 15 || [token containsString:@"/"]) return 2;
            NSString *signal = [[cache stringByAppendingPathComponent:token] stringByAppendingPathComponent:@"ready"];
            if (![@"shown" writeToFile:[root stringByAppendingPathComponent:@"window-shown"]
                atomically:YES encoding:NSUTF8StringEncoding error:nil]) return 3;
            return [@"ready" writeToFile:signal atomically:YES encoding:NSUTF8StringEncoding error:nil] ? 0 : 4;
        }
    }
    return 5;
}
