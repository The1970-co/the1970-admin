// Add to the App target. No changes to the Capacitor delegate or Face ID.
@import UIKit;
@import WebKit;
@import Photos;
@import ImageIO;
#import <objc/runtime.h>

static NSString *const handlerName = @"operationsSaveChatPhoto";
static char installedKey;
static const NSUInteger maxBytes = 25 * 1024 * 1024;
typedef void (^PhotoReply)(id, NSString *);

@interface OperationsChatPhotos : NSObject <WKScriptMessageHandlerWithReply>
@property(nonatomic,strong) NSMutableData *pending;
@property(nonatomic,copy) NSString *token;
@property(nonatomic) NSUInteger total;
@property(nonatomic) BOOL saving;
@end

@implementation OperationsChatPhotos

+ (void)load {
    NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
    [center addObserver:self selector:@selector(scan:) name:UIApplicationDidBecomeActiveNotification object:nil];
    [center addObserver:self selector:@selector(scan:) name:UIWindowDidBecomeVisibleNotification object:nil];
}

+ (void)scan:(NSNotification *)notification {
    dispatch_async(dispatch_get_main_queue(), ^{
        for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
            if (![scene isKindOfClass:UIWindowScene.class]) continue;
            for (UIWindow *window in ((UIWindowScene *)scene).windows) {
                UIView *root = window.rootViewController.viewIfLoaded;
                if (root) [self installIn:root];
            }
        }
    });
}

+ (void)installIn:(UIView *)view {
    if ([view isKindOfClass:WKWebView.class]) {
        WKUserContentController *controller = ((WKWebView *)view).configuration.userContentController;
        if (controller && !objc_getAssociatedObject(controller, &installedKey)) {
            [controller addScriptMessageHandlerWithReply:[OperationsChatPhotos new]
                                          contentWorld:WKContentWorld.pageWorld
                                                  name:handlerName];
            objc_setAssociatedObject(controller, &installedKey, @YES, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
        }
        return;
    }
    for (UIView *child in view.subviews) [self installIn:child];
}

- (void)clear {
    self.pending = nil;
    self.token = nil;
    self.total = 0;
}

- (void)write:(NSData *)bytes reply:(PhotoReply)reply {
    CGImageSourceRef source = CGImageSourceCreateWithData((__bridge CFDataRef)bytes, NULL);
    NSString *type = source ? (__bridge NSString *)CGImageSourceGetType(source) : nil;
    BOOL valid = source && CGImageSourceGetCount(source) > 0 &&
        [@[@"public.jpeg", @"public.png", @"org.webmproject.webp"] containsObject:type ?: @""];
    if (source) CFRelease(source);
    if (!valid) { reply(@"invalid",nil); return; }
    self.saving = YES;
    [PHPhotoLibrary requestAuthorizationForAccessLevel:PHAccessLevelAddOnly handler:^(PHAuthorizationStatus status) {
        if (status != PHAuthorizationStatusAuthorized && status != PHAuthorizationStatusLimited) {
            dispatch_async(dispatch_get_main_queue(), ^{
                self.saving = NO;
                reply(@"denied",nil);
            });
            return;
        }
        [PHPhotoLibrary.sharedPhotoLibrary performChanges:^{
            PHAssetCreationRequest *asset = [PHAssetCreationRequest creationRequestForAsset];
            [asset addResourceWithType:PHAssetResourceTypePhoto data:bytes options:nil];
        } completionHandler:^(BOOL success, NSError *error) {
            dispatch_async(dispatch_get_main_queue(), ^{
                self.saving = NO;
                reply(success ? @"saved" : @"failed",nil);
            });
        }];
    }];
}

- (void)userContentController:(WKUserContentController *)controller
      didReceiveScriptMessage:(WKScriptMessage *)message
                 replyHandler:(void (^)(id _Nullable, NSString * _Nullable))reply {
    WKSecurityOrigin *origin = message.frameInfo.securityOrigin;
    NSURL *url = message.webView.URL;
    if (!message.frameInfo.isMainFrame ||
        ![origin.protocol isEqualToString:@"https"] ||
        ![origin.host isEqualToString:@"operations.the1970.co"] ||
        (origin.port != 0 && origin.port != 443) ||
        ![url.scheme isEqualToString:@"https"] || ![url.host isEqualToString:origin.host] ||
        (url.port && url.port.integerValue != 443) ||
        ![message.body isKindOfClass:NSDictionary.class]) {
        reply(@"blocked",nil); return;
    }
    if (self.saving) { reply(@"busy",nil); return; }
    NSString *permission = [NSBundle.mainBundle objectForInfoDictionaryKey:@"NSPhotoLibraryAddUsageDescription"];
    if (![permission isKindOfClass:NSString.class] || !permission.length) { reply(@"config",nil); return; }
    NSDictionary *body = message.body;
    if ([body[@"op"] isEqual:@"begin"]) {
        NSNumber *count = body[@"size"];
        if (![count isKindOfClass:NSNumber.class] || count.integerValue < 1 || count.unsignedIntegerValue > maxBytes) {
            reply(@"invalid",nil); return;
        }
        self.pending = [NSMutableData data];
        self.total = count.unsignedIntegerValue;
        NSString *token = NSUUID.UUID.UUIDString;
        self.token = token;
        __weak typeof(self) weakSelf = self;
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 90 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            if ([weakSelf.token isEqual:token]) [weakSelf clear];
        });
        reply(token,nil); return;
    }
    if (!self.pending || ![self.token isEqual:body[@"token"]]) { reply(@"expired",nil); return; }
    if ([body[@"op"] isEqual:@"chunk"]) {
        NSString *chunk = body[@"data"];
        NSData *data = [chunk isKindOfClass:NSString.class] && chunk.length <= 524288 ?
            [[NSData alloc] initWithBase64EncodedString:chunk options:0] : nil;
        if (!data.length || self.pending.length + data.length > self.total ||
            ![body[@"offset"] isEqual:@(self.pending.length)]) {
            [self clear]; reply(@"invalid",nil); return;
        }
        [self.pending appendData:data];
        reply(@"ok",nil); return;
    }
    if ([body[@"op"] isEqual:@"commit"] && self.pending.length == self.total) {
        NSData *bytes = self.pending;
        [self clear];
        [self write:bytes reply:reply];
        return;
    }
    [self clear]; reply(@"invalid",nil);
}
@end
