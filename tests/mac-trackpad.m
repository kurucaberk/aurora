// Exercise WKWebView's macOS precise-wheel/phase path. Deliver events only
// to our own test view; no event tap, accessibility access or input injection.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

static WKWebView *web;
static NSWindow *window;
static int step;
static NSString *readSource(NSString *path) {
    NSString *text = [NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:nil];
    if (!text) exit(2);
    return text;
}

static void tick(void) {
    // Touch, lift, then a decaying momentum tail. Each phase has its own
    // begin/end marker, even if the finger lifts with zero delta.
    static const int deltas[] = {2,5,9,14,21,30,39,48,54,56,56,0,51,48,42,36,31,25,21,17,12,8,5,3,2,1,0};
    int i = step++;
    if (i == sizeof(deltas)/sizeof(deltas[0])) {
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 350*NSEC_PER_MSEC),dispatch_get_main_queue(),^{
            [web evaluateJavaScript:@"report()" completionHandler:^(id result, NSError *error) {
                NSLog(@"WKWebView momentum %@ %@",result,error);
                if (error || ![result[@"ok"] boolValue]) exit(3);
                exit(0);
            }];
        });
        return;
    }
    CGEventRef cg = CGEventCreateScrollWheelEvent(NULL,kCGScrollEventUnitPixel,2,-deltas[i],0);
    CGEventSetLocation(cg,CGPointMake(300,NSMaxY(NSScreen.screens.firstObject.frame)-200));
    CGEventSetIntegerValueField(cg,kCGScrollWheelEventIsContinuous,1);
    CGEventSetIntegerValueField(cg,kCGScrollWheelEventScrollPhase,i==0 ? 1 : i<11 ? 2 : i==11 ? 4 : 0);
    CGEventSetIntegerValueField(cg,kCGScrollWheelEventMomentumPhase,i<12 ? 0 : i==12 ? 1 : i==26 ? 3 : 2);
    NSEvent *event = [NSEvent eventWithCGEvent:cg];
    CFRelease(cg);
    if (!event.hasPreciseScrollingDeltas || (i>12 && i<26 && event.momentumPhase==NSEventPhaseNone)) exit(4);
    [web scrollWheel:event];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 24*NSEC_PER_MSEC),dispatch_get_main_queue(),^{ tick(); });
}

@interface TestNavigation : NSObject <WKNavigationDelegate>
@end
@implementation TestNavigation
- (void)webView:(WKWebView *)view didFinishNavigation:(WKNavigation *)navigation {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 300*NSEC_PER_MSEC), dispatch_get_main_queue(), ^{ tick(); });
}
@end

int main(void) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
        NSRect frame=NSMakeRect(0,0,640,440);
        window=[[NSWindow alloc] initWithContentRect:frame styleMask:NSWindowStyleMaskTitled
            backing:NSBackingStoreBuffered defer:NO];
        web=[[WKWebView alloc] initWithFrame:frame configuration:[WKWebViewConfiguration new]];
        static TestNavigation *navigation;
        navigation=[TestNavigation new];
        web.navigationDelegate=navigation;
        window.contentView=web;
        [window makeKeyAndOrderFront:nil];
        [NSApp activateIgnoringOtherApps:YES];
        // Hosted Macs enable Reduce Motion. Exercise the existing motion rules
        // in this test document only. tests/mac.cjs covers the reduced mode.
        NSString *snowCSS = [readSource(@"desktop/macos.css")
            stringByReplacingOccurrencesOfString:@"@media (prefers-reduced-motion:no-preference)"
            withString:@"@media all"];
        NSString *html=[NSString stringWithFormat:
            @"<!doctype html><html class='platform-macos'><style>%@"
            "body{padding:0;margin:0}#mainContent{height:440px;overflow:auto;scroll-behavior:smooth}"
            "#seasonalStarfield{position:fixed;inset:0;pointer-events:none;overflow:hidden}"
            "</style><body><div id=seasonalStarfield><img src='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRj0AAAAASUVORK5CYII=' class=mac-snow-strip style='--fall:32s;--offset:-4s;--sway:5px;width:25%%'></div>"
            "<main id=mainContent><div style='height:3000px;backdrop-filter:blur(10px)'></div></main>"
            "<script>%@\n"
            "const panel=document.querySelector('main'),ice=document.querySelector('img');"
            "let before=0,after=0,frames=0,wheels=0, cancelled=0, moves=0, topY=0, still=0, longest=0, last=0;"
            "panel.addEventListener('wheel',e=>{wheels++;if(e.defaultPrevented)cancelled++},{passive:true});"
            "function sample(now){const y=ice.getBoundingClientRect().top;"
            "frames++;if(Math.abs(y-topY)>.04){if(!wheels)before++;else if(!panel.hasAttribute('data-mac-scrolling'))after++;}"
            "if(wheels && panel.hasAttribute('data-mac-scrolling')){"
              "if(Math.abs(y-topY)>.04){moves++;still=0}else if(last)still+=now-last;"
              "longest=Math.max(longest,still)}"
            "last=now;topY=y;requestAnimationFrame(sample)}requestAnimationFrame(sample);"
            "function report(){const top=panel.scrollTop;return {before,after,frames,wheels,cancelled,top,moves,longest,topY,"
              "motion:getComputedStyle(ice).animation,trans:getComputedStyle(ice).transform,h:ice.offsetHeight,"
              "reduced:matchMedia('(prefers-reduced-motion:reduce)').matches,"
              "ok:before>1&&after>0&&top>150&&wheels>0&&cancelled===0&&moves>5&&longest<150&&!panel.hasAttribute('data-mac-scrolling')}}"
            "</script>",snowCSS,readSource(@"desktop/mac-scroll.js")];
        [web loadHTMLString:html baseURL:nil];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 20*NSEC_PER_SEC),dispatch_get_main_queue(),^{ exit(5); });
        [NSApp run];
    }
    return 6;
}
