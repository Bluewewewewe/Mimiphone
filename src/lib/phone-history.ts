/**
 * 手机界面的「返回上一级」历史栈。
 *
 * 问题：整个小手机是 /phone 一个页面，里面的桌面 → App → 子页都是 React state
 * 切出来的，浏览器历史里只有一条。用户按手机 / 浏览器的返回键，直接就从
 * /phone 退到登录页了，中间那些层级全被跳过。
 *
 * 做法：每往下一层（进 App、进设置子页、进帖子详情……）就往浏览器历史里塞
 * 一条，并记下「怎么退回这一层」的还原函数。用户按返回键时 popstate 触发，
 * 我们把最上面那层的还原函数跑一遍，界面就退回上一层，而不是整页退出。
 *
 * 内部那些「← 返回」按钮也走 goBackLayer()，让历史栈和界面对得上，
 * 不然按两次返回会退两层。
 */

type Restore = () => void;

const layers: Restore[] = [];
let installed = false;

function install() {
    if (installed || typeof window === "undefined") return;
    installed = true;
    window.addEventListener("popstate", () => {
        const restore = layers.pop();
        if (restore) restore();
    });
}

/** 往下一层时调用：push 一条历史，并记住怎么还原到当前这一层 */
export function pushLayer(restore: Restore) {
    if (typeof window === "undefined") return;
    install();
    layers.push(restore);
    window.history.pushState({ phoneLayer: layers.length }, "");
}

/** 现在叠了几层 */
export function layerDepth() {
    return layers.length;
}

/**
 * 内部返回按钮用：有层级就交给浏览器历史回退（popstate 里会还原），
 * 没层级返回 false，调用方自己决定要不要做别的。
 */
export function goBackLayer(): boolean {
    if (typeof window === "undefined" || layers.length === 0) return false;
    window.history.back();
    return true;
}

/** 退出登录、整页重载这类场景，把栈清空 */
export function resetLayers() {
    layers.length = 0;
}
