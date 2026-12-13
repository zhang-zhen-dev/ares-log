// 假登录的全部逻辑。
// 注意：账号密码是明文写在这里的，任何人查看源码都能看到，也不是任何安全措施，
// 只用来体验"登录→记住状态→退出"这条流程。

// 想改成自己的账号密码，只改下面两行
var ACCOUNT_USER = "ares";
var ACCOUNT_PASS = "1234";

// 浏览器里保存登录状态用的"钥匙名"
var LOGIN_KEY = "ares_user";

// 校验账号密码
function checkAccount(user, pass) {
    return user === ACCOUNT_USER && pass === ACCOUNT_PASS;
}

// 读当前登录的用户名，没登录就返回 null
function getLoggedUser() {
    return localStorage.getItem(LOGIN_KEY);
}

// 首页导航栏：已登录显示"退出（用户名）"，未登录保持"登录"
function renderLoginState() {
    var link = document.querySelector("#login-link");
    if (!link) {
        return;
    }

    var user = getLoggedUser();
    if (!user) {
        return;
    }

    link.textContent = "退出（" + user + "）";
    link.href = "#";
    link.onclick = function (event) {
        event.preventDefault();
        localStorage.removeItem(LOGIN_KEY);   // 删掉登录标记
        location.reload();                    // 刷新页面，回到未登录状态
    };
}

renderLoginState();
