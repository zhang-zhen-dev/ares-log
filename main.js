// 这是 JavaScript 文件：整个网站的"肌肉"，让页面能响应操作
// 用 // 开头的是注释，只给人看，浏览器会忽略

// 第一步【找】：在页面里找到 id 叫 theme-btn 的那个按钮
var btn = document.querySelector("#theme-btn");

// 【查账本】页面一打开就先执行这几行：看看账本里记的是不是"夜间"
// localStorage 是浏览器给每个网站发的小账本，跳页、关浏览器都不会丢
if (localStorage.getItem("theme") === "dark") {
    document.body.classList.add("dark");   // add = 只贴上（不像 toggle 那样来回切）
    btn.textContent = "日间模式";
}

// 第二步【听】：告诉浏览器——这个按钮被点击时，执行大括号里的事
btn.onclick = function () {
    // 第三步【改】：给 <body> 贴上 dark 标签；再点一下就撕掉
    document.body.classList.toggle("dark");

    // 改完顺手【记账】：把当前模式写进账本，下一个页面打开时就能读到
    if (document.body.classList.contains("dark")) {
        btn.textContent = "日间模式";
        localStorage.setItem("theme", "dark");
    } else {
        btn.textContent = "夜间模式";
        localStorage.setItem("theme", "light");
    }
};

/* ===== 下面几个是新加的小功能 ===== */

// 1) 目录页：搜索 + 分类筛选 + 本地收藏
// 三件事共用同一个 applyFilter，因为它们都在"决定哪条显示、哪条隐藏"
(function initListTools() {
    var list = document.querySelector("#guide-list");
    var buttons = document.querySelectorAll(".filter-btn");

    if (!list) {
        return;   // 这个页面没有攻略列表，直接跳过
    }

    var FAV_KEY = "ares_favs";          // 收藏存在浏览器账本里的名字
    var currentCat = "all";             // 当前选中的分类

    // 读收藏列表（存的是 JSON 字符串，要转回数组）
    function getFavs() {
        return JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
    }

    // 写回收藏列表
    function saveFavs(favs) {
        localStorage.setItem(FAV_KEY, JSON.stringify(favs));
    }

    // 核心：根据"搜索词 + 当前分类"决定每条显示还是隐藏
    function applyFilter() {
        var box = document.querySelector("#search-box");
        var keyword = box ? box.value.trim().toLowerCase() : "";
        var favs = getFavs();
        var items = list.querySelectorAll("li");

        for (var i = 0; i < items.length; i++) {
            var item = items[i];
            var key = item.getAttribute("data-key");
            var cat = item.getAttribute("data-cat");

            var okCat;
            if (currentCat === "all") {
                okCat = true;
            } else if (currentCat === "fav") {
                okCat = favs.indexOf(key) >= 0;     // 只显示收藏过的
            } else {
                okCat = (cat === currentCat);
            }

            var okKeyword = item.textContent.toLowerCase().indexOf(keyword) >= 0;
            item.style.display = (okCat && okKeyword) ? "" : "none";
        }
    }

    // 分类按钮：点了就切换，同时把高亮挪过去
    for (var b = 0; b < buttons.length; b++) {
        buttons[b].onclick = function () {
            for (var k = 0; k < buttons.length; k++) {
                buttons[k].classList.remove("active");
            }
            this.classList.add("active");
            currentCat = this.getAttribute("data-cat");
            applyFilter();
        };
    }

    // 把每条的星星画成实心或空心
    function renderStars() {
        var favs = getFavs();
        var stars = list.querySelectorAll(".star-btn");

        for (var i = 0; i < stars.length; i++) {
            var key = stars[i].parentNode.getAttribute("data-key");
            stars[i].textContent = favs.indexOf(key) >= 0 ? "★" : "☆";
        }
    }

    // 星星：点一下收藏，再点取消
    var stars = list.querySelectorAll(".star-btn");
    for (var s = 0; s < stars.length; s++) {
        stars[s].onclick = function (event) {
            event.preventDefault();      // 别让点击穿透到外层链接
            event.stopPropagation();

            var key = this.parentNode.getAttribute("data-key");
            var favs = getFavs();
            var pos = favs.indexOf(key);

            if (pos >= 0) {
                favs.splice(pos, 1);     // 已收藏 → 删掉
            } else {
                favs.push(key);          // 没收藏 → 加进去
            }

            saveFavs(favs);
            renderStars();
            applyFilter();
        };
    }

    // 搜索框改动时也重新筛选
    var box = document.querySelector("#search-box");
    if (box) {
        box.oninput = applyFilter;
    }

    renderStars();
    applyFilter();
})();

// 2) 页脚：每个页面自动补一段，省得每个 HTML 都手写一遍
(function renderFooter() {
    if (document.querySelector(".site-footer")) {
        return;   // 已经有了就不重复加
    }

    // document.lastModified 是"这份文件最后的修改时间"，部署后就是发布时间
    var date = new Date(document.lastModified);
    var stamp = date.getFullYear() + "-" + (date.getMonth() + 1) + "-" + date.getDate();

    var footer = document.createElement("footer");
    footer.className = "site-footer";
    footer.textContent = "阿瑞斯日志 · 最后更新 " + stamp + " · 个人游戏记录站";
    document.body.appendChild(footer);
})();

// 4) AI 助手入口：全站右下角悬浮按钮，点了跳到扣子商店的聊天页
// 说明：用的是"公开链接"方式，不需要令牌，也不会把任何密钥放进页面
(function renderAiEntry() {
    var AI_URL = "https://lite.trae.cn/store/agent/7718670811493957667?bot_id=true";

    if (document.querySelector(".ai-entry")) {
        return;   // 已经有了就不重复加
    }

    var link = document.createElement("a");
    link.className = "ai-entry";
    link.href = AI_URL;
    link.target = "_blank";        // 新标签页打开，不打断看攻略
    link.rel = "noopener";         // 安全习惯：不把本页句柄交给新页面
    link.textContent = "问 AI 助手";
    document.body.appendChild(link);
})();

// 3) 留言提交：自己发请求，只有"服务器确认成功"才记一次
// 好处：① 提交不跳页，结果就地显示；② 失败不扣次数
// 注意：限流记录仍存在访客浏览器里，清缓存就失效，挡的是手滑连点，不是恶意刷
(function limitComment() {
    var form = document.querySelector(".form-box[action*='web3forms']");

    if (!form) {
        return;   // 这一页没有留言表单，跳过
    }

    var LIMIT = 5;                       // 每天允许的条数

    // 账本名字里带上日期：今天用 ares_cmt_2026-12-13，明天自动换成新的，等于每天清零
    var today = new Date();
    var dayKey = "ares_cmt_" + today.getFullYear() + "-" + (today.getMonth() + 1) + "-" + today.getDate();

    var used = parseInt(localStorage.getItem(dayKey) || "0", 10);   // 已经成功发了几条

    // 剩余次数提示
    var tip = document.createElement("p");
    tip.className = "form-tip";
    tip.textContent = "今天还可以提交 " + (LIMIT - used) + " 条。";
    form.appendChild(tip);

    // 结果提示区：成功、失败、验证没做，都写在这里，不跳页
    var result = document.createElement("p");
    result.className = "form-tip";
    form.appendChild(result);

    var submitBtn = form.querySelector("button[type='submit']");

    form.addEventListener("submit", function (event) {
        event.preventDefault();     // 拦下浏览器的默认跳页，改由下面自己发请求

        if (used >= LIMIT) {
            result.textContent = "今天已经提交 " + LIMIT + " 条了，明天再来吧。";
            result.style.color = "#d9534f";
            return;
        }

        // 先检查人机验证：hCaptcha 通过后会往表单里塞一个 h-captcha-response
        var captcha = form.querySelector("textarea[name='h-captcha-response']");
        if (captcha && !captcha.value) {
            result.textContent = "请先完成上面的人机验证。";
            result.style.color = "#d9534f";
            return;
        }

        submitBtn.disabled = true;          // 防止连点重复提交
        submitBtn.textContent = "提交中…";
        result.textContent = "";

        fetch(form.action, {
            method: "POST",
            headers: { "Accept": "application/json" },   // 让服务器回 JSON 而不是跳页
            // 关键：用 URLSearchParams 转成 URL 编码再发
            // 若直接传 FormData（multipart 格式），中文字段名会被当成单字节，收件时变成乱码
            body: new URLSearchParams(new FormData(form))
        })
        .then(function (response) {
            return response.json();
        })
        .then(function (res) {
            if (res.success) {
                used = used + 1;                              // 只有这里才真正记账
                localStorage.setItem(dayKey, used);
                tip.textContent = "今天还可以提交 " + (LIMIT - used) + " 条。";
                result.textContent = "留言已送达，谢谢！";
                result.style.color = "#2f6fed";
                form.reset();                                 // 清空表单
                if (window.hcaptcha) {
                    window.hcaptcha.reset();                  // 验证框也要重置
                }
            } else {
                result.textContent = "提交失败：" + (res.message || "请稍后再试");
                result.style.color = "#d9534f";
            }
        })
        .catch(function () {
            result.textContent = "网络好像不通，稍后再试。";
            result.style.color = "#d9534f";
        })
        .then(function () {
            submitBtn.disabled = false;
            submitBtn.textContent = "提交留言";
        });
    });
})();
