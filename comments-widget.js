// 每篇攻略页底部的评论区
// 登录统一走导航栏最左边的圆形入口（auth-nav.js），这里只负责"显示评论 + 发表评论"
// 用法：在攻略页 </body> 前加 <script src="../comments-widget.js"></script>
(function ()
{
    // 当前页面路径，用来区分"这条评论属于哪篇攻略"
    var PAGE_KEY = location.pathname;

    // ---------- 小工具 ----------
    function api(url, options)
    {
        return fetch(url, Object.assign({ credentials: "same-origin" }, options || {}))
            .then(function (response) { return response.json(); });
    }

    function el(tag, className, text)
    {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    // 没上传头像时，用用户名算一个固定颜色（跟导航栏那颗圆保持一致的做法）
    function colorOf(name)
    {
        var sum = 0;
        for (var i = 0; i < name.length; i++)
        {
            sum += name.charCodeAt(i);
        }
        return "hsl(" + (sum * 37 % 360) + ", 55%, 45%)";
    }

    // ---------- 评论区结构 ----------
    var wrap = el("section", "cmt-wrap");
    wrap.innerHTML =
        '<h2>玩家评论</h2>' +
        '<p class="cmt-status">当前状态：未登录</p>' +
        '<p class="cmt-guest">想发言？点页面左上角的圆形头像登录；第一次来，就在那个页面点「注册新账号」。</p>' +
        '<div class="cmt-post">' +
        '  <textarea class="field" id="cmt-text" rows="3" placeholder="最多 200 字"></textarea>' +
        '  <button class="btn" id="cmt-send">发表评论</button>' +
        '</div>' +
        '<div id="cmt-list"></div>';

    document.body.appendChild(wrap);

    var statusEl = wrap.querySelector(".cmt-status");
    var guestEl = wrap.querySelector(".cmt-guest");
    var listEl = wrap.querySelector("#cmt-list");
    var postBox = wrap.querySelector(".cmt-post");

    // ---------- 登录状态切换显示 ----------
    function setUser(name)
    {
        if (name)
        {
            statusEl.textContent = "当前状态：已登录（" + name + "）";
            guestEl.style.display = "none";    // 已经登录，不需要提示
            postBox.style.display = "";        // 露出输入框
        }
        else
        {
            statusEl.textContent = "当前状态：未登录";
            guestEl.style.display = "";
            postBox.style.display = "none";    // 没登录就藏起输入框
        }
    }

    // ---------- 一条评论左边的圆形头像 ----------
    function avatarNode(item)
    {
        var box = el("span", "cmt-avatar");

        if (item.avatar)
        {
            var img = document.createElement("img");
            img.src = item.avatar;
            img.alt = "";
            box.appendChild(img);
        }
        else
        {
            box.textContent = item.username.charAt(0).toUpperCase();
            box.style.color = colorOf(item.username);
        }

        return box;
    }

    // ---------- 渲染评论列表 ----------
    function loadComments()
    {
        api("/api/comments?page=" + encodeURIComponent(PAGE_KEY)).then(function (list)
        {
            listEl.innerHTML = "";

            if (!list.length)
            {
                listEl.appendChild(el("p", "cmt-empty", "还没有评论，来说第一句。"));
                return;
            }

            list.forEach(function (item)
            {
                var row = el("div", "comment");
                row.appendChild(avatarNode(item));

                var body = el("div", "cmt-body");

                var head = el("div", "cmt-head");
                head.appendChild(el("b", null, item.username));
                head.appendChild(el("span", "time", new Date(item.createdAt).toLocaleString()));

                body.appendChild(head);
                body.appendChild(el("p", "cmt-text", item.content));
                row.appendChild(body);

                listEl.appendChild(row);
            });
        });
    }

    // ---------- 发表评论 ----------
    wrap.querySelector("#cmt-send").onclick = function ()
    {
        api("/api/comments", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                content: wrap.querySelector("#cmt-text").value.trim(),
                page: PAGE_KEY
            })
        }).then(function (result)
        {
            if (result.error)
            {
                alert(result.error);
                return;
            }
            wrap.querySelector("#cmt-text").value = "";
            loadComments();
        });
    };

    // ---------- 初始化 ----------
    api("/api/me").then(function (result) { setUser(result.username); });
    loadComments();
})();
