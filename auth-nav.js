// 导航栏最左边的圆形登录入口（真后端版）
// 引入方式：页面 </body> 前写 <script src="auth-nav.js"></script>
// pages 文件夹里的页面要写 ../auth-nav.js
// 样式在 auth.css 里，记得页面 <head> 也要引入
(function ()
{
    // 脚本自己知道自己被加载的完整地址，据此反推出"网站根目录"
    // 例：http://localhost:3000/auth-nav.js  →  http://localhost:3000/
    var BASE = document.currentScript.src.replace(/auth-nav\.js.*$/, "");

    var nav = document.querySelector("nav");
    if (!nav)
    {
        return;   // 这页没有导航栏，跳过
    }

    // ---------- 数字工具 ----------
    function get(url)
    {
        return fetch(url, { credentials: "same-origin" }).then(function (r) { return r.json(); });
    }

    function post(url, body)
    {
        return fetch(url, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body || {})
        }).then(function (r) { return r.json(); });
    }

    // 没上传头像时，用用户名算一个固定颜色，每个名字颜色都不一样但不会变
    function colorOf(name)
    {
        var sum = 0;
        for (var i = 0; i < name.length; i++)
        {
            sum += name.charCodeAt(i);
        }
        return "hsl(" + (sum * 37 % 360) + ", 55%, 45%)";
    }

    // ---------- 搭结构 ----------
    var wrap = document.createElement("div");
    wrap.className = "nav-user-wrap";

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "nav-user";
    btn.textContent = "登录";

    var card = document.createElement("div");
    card.className = "user-card";

    wrap.appendChild(btn);
    wrap.appendChild(card);
    nav.insertBefore(wrap, nav.firstChild);   // 插到导航栏最左边

    // 当前登录的人，未登录时 username 是 null
    var me = { username: null, avatar: null };

    // ---------- 把圆形按钮画成"登录"或"头像" ----------
    function paint()
    {
        btn.innerHTML = "";
        btn.style.color = "";        // 每次重画先把上次的行内样式清掉
        btn.style.fontSize = "";

        if (!me.username)
        {
            btn.textContent = "登录";
            btn.title = "点这里登录";
            return;
        }

        btn.title = me.username;

        if (me.avatar)
        {
            var img = document.createElement("img");
            img.src = me.avatar;
            img.alt = "头像";
            btn.appendChild(img);
        }
        else
        {
            // 还没传过图：显示用户名首字母
            btn.textContent = me.username.charAt(0).toUpperCase();
            btn.style.color = colorOf(me.username);
            btn.style.fontSize = "14px";
        }
    }

    // ---------- 已登录时，卡片里的内容 ----------
    function renderCard()
    {
        card.innerHTML = "";

        if (!me.username)
        {
            return;
        }

        var name = document.createElement("div");
        name.className = "uc-name";
        name.textContent = me.username;
        card.appendChild(name);

        // 个人中心入口
        var profile = document.createElement("button");
        profile.type = "button";
        profile.className = "uc-btn uc-primary";
        profile.textContent = "个人中心";
        profile.onclick = function ()
        {
            location.href = BASE + "pages/profile.html";
        };
        card.appendChild(profile);

        var file = document.createElement("input");
        file.type = "file";
        file.accept = "image/*";
        file.style.display = "none";
        card.appendChild(file);

        var upload = document.createElement("button");
        upload.type = "button";
        upload.className = "uc-btn";
        upload.textContent = "更换头像";
        upload.onclick = function () { file.click(); };
        card.appendChild(upload);

        file.onchange = function ()
        {
            if (file.files[0])
            {
                uploadAvatar(file.files[0]);
            }
        };

        var tip = document.createElement("p");
        tip.className = "uc-tip";
        tip.textContent = "选一张图，会自动裁成正方形";
        card.appendChild(tip);

        var out = document.createElement("button");
        out.type = "button";
        out.className = "uc-btn";
        out.textContent = "退出登录";
        out.onclick = function ()
        {
            post(BASE + "api/logout").then(function () { location.reload(); });
        };
        card.appendChild(out);
    }

    // ---------- 选图 → 裁成正方形 → 上传 ----------
    function uploadAvatar(file)
    {
        if (file.type.indexOf("image/") !== 0)
        {
            alert("请选一张图片文件");
            return;
        }

        var reader = new FileReader();

        reader.onload = function ()
        {
            var img = new Image();

            img.onload = function ()
            {
                var SIZE = 160;   // 最后存成 160×160，够用又省空间

                // 取短边当正方形边长，再从中间开始裁，人物不会偏到一边
                var side = Math.min(img.width, img.height);
                var sx = (img.width - side) / 2;
                var sy = (img.height - side) / 2;

                var canvas = document.createElement("canvas");
                canvas.width = SIZE;
                canvas.height = SIZE;
                canvas.getContext("2d").drawImage(img, sx, sy, side, side, 0, 0, SIZE, SIZE);

                // 统一转成 PNG 再传，后端只认这一种
                post(BASE + "api/avatar", { dataUrl: canvas.toDataURL("image/png") })
                    .then(function (res)
                    {
                        if (res.error)
                        {
                            alert(res.error);
                            return;
                        }
                        me.avatar = res.avatar;
                        paint();
                        card.classList.remove("show");
                    })
                    .catch(function ()
                    {
                        alert("上传失败：后端是不是没开？");
                    });
            };

            img.src = reader.result;
        };

        reader.readAsDataURL(file);
    }

    // ---------- 点击行为 ----------
    btn.onclick = function (event)
    {
        event.stopPropagation();   // 别让下面的"点页面空白处关闭"立刻把它关掉

        if (!me.username)
        {
            // 未登录：带上当前页面地址，登录成功后原路跳回
            var next = location.pathname + location.search;
            location.href = BASE + "pages/login.html?next=" + encodeURIComponent(next);
            return;
        }

        renderCard();                       // 每次点都重画，保证是最新状态
        card.classList.toggle("show");
    };

    // ---------- 鼠标悬停也能展开（手机没有悬停，就用点击） ----------
    var hideTimer = null;

    wrap.addEventListener("mouseenter", function ()
    {
        if (!me.username) return;          // 未登录不弹菜单，点一下直接去登录页

        clearTimeout(hideTimer);
        if (!card.classList.contains("show"))
        {
            renderCard();
            card.classList.add("show");
        }
    });

    wrap.addEventListener("mouseleave", function ()
    {
        // 稍微延迟一下，鼠标从圆钮移到卡片上时不会闪
        hideTimer = setTimeout(function () { card.classList.remove("show"); }, 260);
    });

    card.addEventListener("mouseenter", function () { clearTimeout(hideTimer); });

    // 点页面其他地方就收起卡片
    document.addEventListener("click", function (event)
    {
        if (!wrap.contains(event.target))
        {
            card.classList.remove("show");
        }
    });

    // ---------- 初始化：问后端"我是谁" ----------
    get(BASE + "api/me")
        .then(function (res)
        {
            me.username = res.username;
            me.avatar = res.avatar;
            paint();
        })
        .catch(function ()
        {
            // 后端没开就保持"登录"按钮，点了会跳登录页并提示
        });
})();
