#import <Foundation/Foundation.h>
#import <UserNotifications/UserNotifications.h>
#import <dispatch/dispatch.h>

@interface AuroraNotificationDelegate : NSObject <UNUserNotificationCenterDelegate>
@end

@implementation AuroraNotificationDelegate
- (void)userNotificationCenter:(UNUserNotificationCenter *)center
       willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))finish {
    if (@available(macOS 11.0, *)) {
        finish(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionSound);
    } else {
        finish(UNNotificationPresentationOptionAlert | UNNotificationPresentationOptionSound);
    }
}
@end

// Called on a worker. The center holds its delegate weakly. Keep a single
// delegate alive for all deliveries, including while Aurora is frontmost.
int aurora_notify(const char *title, const char *body) {
    @autoreleasepool {
        if ([NSThread isMainThread] || !NSBundle.mainBundle.bundleIdentifier) return 0;
        UNMutableNotificationContent *content = [UNMutableNotificationContent new];
        content.title = [NSString stringWithUTF8String:title];
        content.body = [NSString stringWithUTF8String:body];
        content.sound = UNNotificationSound.defaultSound;
        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        __block BOOL submitted = NO;
        dispatch_async(dispatch_get_main_queue(), ^{
            static AuroraNotificationDelegate *delegate;
            if (!delegate) delegate = [AuroraNotificationDelegate new];
            UNUserNotificationCenter *center = UNUserNotificationCenter.currentNotificationCenter;
            center.delegate = delegate;
            [center requestAuthorizationWithOptions:(UNAuthorizationOptionAlert | UNAuthorizationOptionSound)
                 completionHandler:^(BOOL granted, NSError *error) {
                if (!granted || error) {
                    dispatch_semaphore_signal(done);
                    return;
                }
                UNNotificationRequest *request = [UNNotificationRequest
                    requestWithIdentifier:NSUUID.UUID.UUIDString content:content trigger:nil];
                [center addNotificationRequest:request withCompletionHandler:^(NSError *failure) {
                    submitted = failure == nil;
                    dispatch_semaphore_signal(done);
                }];
            }];
        });
        if (dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 45 * NSEC_PER_SEC))) return 0;
        return submitted ? 1 : 0;
    }
}
