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
