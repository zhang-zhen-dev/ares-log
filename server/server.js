// 本地后端：为「阿瑞斯日志」提供真实注册 / 登录 / 评论
// 只在本机运行，部署到 Trae 或 GitHub Pages 时不会生效（它们只能托管静态文件）
// 启动：cd ~/Desktop/阿瑞斯日志 && node server.js
const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// 发邮件用的库。没装也不影响服务启动，只是注册时会提示未配置
let nodemailer = null;
try
{
    nodemailer = require("nodemailer");
}
catch (err)
{
    console.log("提示：没找到 nodemailer，注册邮件功能暂不可用");
}

const PORT = 3000;
const ROOT = path.join(__dirname, "..");          // 网站根目录（server 的上一级）
const DATA_FILE = path.join(__dirname, "data.json");   // 用户与评论的存储文件

// 头像图片存放文件夹（第一次运行自动创建）
const AVATAR_DIR = path.join(__dirname, "avatars");
if (!fs.existsSync(AVATAR_DIR))
{
    fs.mkdirSync(AVATAR_DIR);
}

// 积分商店的安装包目录：不通过静态服务暴露，只能走 /api/shop/download 鉴权后取
const DOWNLOAD_DIR = path.join(__dirname, "downloads");

// 商店商品。files[].name 必须是 downloads 目录里的真实文件名
const SHOP_ITEMS = [
    {
        id: "task-checklist",
        name: "任务清单",
        tagline: "轻量的本地任务管理工具",
        description: "把待办事项写下来，分类整理，做完勾掉。数据全部保存在你自己的电脑上，不上传云端。",
        price: 50,
        icon: "✓",
        files: [
            { platform: "macOS", key: "mac", name: "task-checklist-mac.dmg", label: "下载 .dmg" },
            { platform: "Windows", key: "win", name: "task-checklist-win.exe", label: "下载 .exe" },
        ],
    },
];

// 把商品整理成前端直接能用的样子：补上文件大小、是否已兑换
function shopPayload(user)
{
    const owned = (user && user.purchases) || [];

    return SHOP_ITEMS.map((item) =>
    {
        const files = item.files.map((f) =>
        {
            const full = path.join(DOWNLOAD_DIR, f.name);
            const exists = fs.existsSync(full);
            return {
                platform: f.platform,
                key: f.key,
                label: f.label,
                size: exists ? fs.statSync(full).size : 0,
                exists: exists,
            };
        });

        return {
            id: item.id,
            name: item.name,
            tagline: item.tagline,
            description: item.description,
            price: item.price,
            icon: item.icon,
            files: files,
            owned: owned.indexOf(item.id) >= 0,
        };
    });
}

// 头像文件的路径：用户名可能带中文或符号，直接当文件名容易出问题
// 所以先用 md5 把用户名"压"成一串固定长度的字母数字，再当文件名
function avatarPath(username)
{
    const key = crypto.createHash("md5").update(username).digest("hex");
    return path.join(AVATAR_DIR, key + ".png");
}

// 给前端的头像地址；没传过图就返回 null，前端自己画首字母
function avatarUrl(username)
{
    if (!fs.existsSync(avatarPath(username))) return null;
    const key = crypto.createHash("md5").update(username).digest("hex");
    // 后面拼版本号：换了头像后地址变了，浏览器就不会拿旧缓存
    const version = fs.statSync(avatarPath(username)).mtimeMs | 0;
    return "/avatars/" + key + ".png?v=" + version;
}

// ---------- 积分 ----------
// 取本地日期，形如 2026-12-21，用来判断"今天领过没有"
function todayKey()
{
    return new Date().toLocaleDateString("sv-SE");
}

// 每日首次登录 +100
function grantLoginBonus(user)
{
    const today = todayKey();
    if (!user || user.lastLoginBonus === today) return 0;
    user.lastLoginBonus = today;
    user.points = (user.points || 0) + 100;
    return 100;
}

// 每日首次发评论 +20
function grantCommentBonus(user)
{
    const today = todayKey();
    if (!user || user.lastCommentBonus === today) return 0;
    user.lastCommentBonus = today;
    user.points = (user.points || 0) + 20;
    return 20;
}

// ---------- 数据读写 ----------
function loadData()
{
    if (!fs.existsSync(DATA_FILE))
    {
        return { users: [], comments: [] };
    }
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
}

function saveData(data)
{
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// ---------- 密码加密：只存哈希，不存明文 ----------
function hashPassword(password, salt)
{
    return crypto.scryptSync(password, salt, 64).toString("hex");
}

// ---------- 发邮件：QQ 邮箱 + SMTP 授权码 ----------
// 配置放在 mail-config.json 里（不进仓库），格式：
// { "user": "你的QQ邮箱@qq.com", "pass": "16位授权码" }
const MAIL_FILE = path.join(__dirname, "mail-config.json");
let mailConfig = null;
// 两种配置方式，任选其一：
// ① 环境变量（凭据不落盘）：ARES_MAIL_USER / ARES_MAIL_PASS
// ② 本地文件 mail-config.json（由你本人创建，不进仓库）
if (process.env.ARES_MAIL_USER && process.env.ARES_MAIL_PASS)
{
    mailConfig = {
        user: process.env.ARES_MAIL_USER,
        pass: process.env.ARES_MAIL_PASS,
        from: process.env.ARES_MAIL_FROM || process.env.ARES_MAIL_USER,
    };
}
else if (fs.existsSync(MAIL_FILE))
{
    try
    {
        mailConfig = JSON.parse(fs.readFileSync(MAIL_FILE, "utf8"));
    }
    catch (err)
    {
        console.log("mail-config.json 格式有误，邮件功能暂不可用");
    }
}

let mailer = null;
function getMailer()
{
    if (!nodemailer || !mailConfig || !mailConfig.user || !mailConfig.pass) return null;
    if (!mailer)
    {
        mailer = nodemailer.createTransport({
            host: "smtp.qq.com",
            port: 465,
            secure: true,
            auth: { user: mailConfig.user, pass: mailConfig.pass },
        });
    }
    return mailer;
}

// 待验证的注册申请：邮箱 -> { username, password, code, expireAt, lastSentAt }
// 只放内存，重启即清空（验证码本来也只有 10 分钟寿命）
const pendingRegistrations = new Map();

function isEmail(value)
{
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

// ---------- 会话：登录后发的通行证 ----------
const sessions = new Map();

// ---------- 工具函数 ----------
function json(res, code, obj)
{
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(obj));
}

function readBody(req)
{
    return new Promise((resolve) =>
    {
        let body = "";
        req.on("data", (chunk) => { body += chunk; });
        req.on("end", () =>
        {
            try { resolve(JSON.parse(body || "{}")); }
            catch { resolve({}); }
        });
    });
}

function currentUser(req)
{
    const cookie = req.headers.cookie || "";
    const matched = cookie.match(/sid=([^;]+)/);
    if (!matched) return null;
    return sessions.get(matched[1]) || null;
}

// ---------------------------------------------------------------
async function handle(req, res)
{
    // ---------- 访问控制：只允许本机与 Tailscale 私有网段 ----------
    // Tailscale 默认给设备分配 100.64.0.0/10 网段的地址，局域网 IP 一律拒绝
    const ip = (req.socket.remoteAddress || "").replace(/^::ffff:/, "");
    const isLocal = ip === "127.0.0.1" || ip === "::1";
    const isTailscale = ip.startsWith("100.");

    if (!isLocal && !isTailscale)
    {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("这个网站只允许在私有网络（Tailscale）内访问。");
    }

    const url = req.url.split("?")[0];

    // ---------- 注册第 1 步：校验信息并发送验证码 ----------
    if (url === "/api/register/send-code" && req.method === "POST")
    {
        const body = await readBody(req);
        const username = (body.username || "").trim();
        const password = body.password || "";
        const email = (body.email || "").trim().toLowerCase();

        if (!username || !password || !email) return json(res, 400, { error: "用户名、密码、邮箱都要填" });
        if (username.length > 20) return json(res, 400, { error: "用户名太长" });
        if (password.length < 6) return json(res, 400, { error: "密码至少 6 位" });
        if (!isEmail(email)) return json(res, 400, { error: "邮箱格式不对" });

        const data = loadData();
        if (data.users.find((u) => u.username === username))
        {
            return json(res, 409, { error: "这个用户名已被占用" });
        }
        if (data.users.find((u) => u.email === email))
        {
            return json(res, 409, { error: "这个邮箱已经注册过了" });
        }

        const sender = getMailer();
        if (!sender)
        {
            return json(res, 500, { error: "服务端还没配置发件邮箱（缺 server/mail-config.json）" });
        }

        // 同一个邮箱 60 秒内只能发一次，防止被刷
        const now = Date.now();
        const old = pendingRegistrations.get(email);
        if (old && now - old.lastSentAt < 60 * 1000)
        {
            const wait = Math.ceil((60 * 1000 - (now - old.lastSentAt)) / 1000);
            return json(res, 429, { error: "发送太频繁，请等 " + wait + " 秒" });
        }

        const code = String(crypto.randomInt(100000, 1000000));
        pendingRegistrations.set(email, {
            username,
            password,
            code,
            expireAt: now + 10 * 60 * 1000,
            lastSentAt: now,
        });

        try
        {
            await sender.sendMail({
                from: mailConfig.from || mailConfig.user,
                to: email,
                subject: "阿瑞斯日志 - 注册验证码",
                text: "你的验证码是：" + code + "，10 分钟内有效。如果这不是你本人操作，请忽略这封邮件。",
            });
        }
        catch (err)
        {
            pendingRegistrations.delete(email);
            console.log("发信失败：" + err.message);
            return json(res, 500, { error: "验证码发送失败，请检查邮箱配置" });
        }

        return json(res, 200, { ok: true, message: "验证码已发送" });
    }

    // ---------- 注册第 2 步：校验验证码并创建账号 ----------
    if (url === "/api/register" && req.method === "POST")
    {
        const body = await readBody(req);
        const username = (body.username || "").trim();
        const password = body.password || "";
        const email = (body.email || "").trim().toLowerCase();
        const code = (body.code || "").trim();

        if (!username || !password || !email || !code)
        {
            return json(res, 400, { error: "用户名、密码、邮箱、验证码都要填" });
        }
        if (username.length > 20) return json(res, 400, { error: "用户名太长" });
        if (password.length < 6) return json(res, 400, { error: "密码至少 6 位" });

        const pending = pendingRegistrations.get(email);
        if (!pending) return json(res, 400, { error: "请先点「发送验证码」" });
        if (Date.now() > pending.expireAt)
        {
            pendingRegistrations.delete(email);
            return json(res, 400, { error: "验证码已过期，请重新获取" });
        }
        if (pending.code !== code) return json(res, 400, { error: "验证码不对" });
        if (pending.username !== username)
        {
            return json(res, 400, { error: "用户名和获取验证码时填的不一致" });
        }

        const data = loadData();
        if (data.users.find((u) => u.username === username))
        {
            return json(res, 409, { error: "这个用户名已被占用" });
        }
        if (data.users.find((u) => u.email === email))
        {
            return json(res, 409, { error: "这个邮箱已经注册过了" });
        }

        const salt = crypto.randomBytes(16).toString("hex");
        data.users.push({
            username,
            email,
            salt,
            passwordHash: hashPassword(password, salt),
            createdAt: Date.now(),
        });
        saveData(data);
        pendingRegistrations.delete(email);

        return json(res, 200, { ok: true });
    }

    // ---------- 登录 ----------
    if (url === "/api/login" && req.method === "POST")
    {
        const { username, password } = await readBody(req);
        const data = loadData();
        const user = data.users.find((u) => u.username === username);

        // 两种失败都返回同一句话，避免泄露"哪些用户名已注册"
        if (!user || hashPassword(password, user.salt) !== user.passwordHash)
        {
            return json(res, 401, { error: "用户名或密码错误" });
        }

        const token = crypto.randomBytes(32).toString("hex");
        sessions.set(token, username);

        // 每日首次登录，送 100 积分
        if (grantLoginBonus(user) > 0) saveData(data);

        // HttpOnly：JS 读不到，能防住大部分 XSS 偷登录态
        res.setHeader("Set-Cookie", `sid=${token}; HttpOnly; Path=/; Max-Age=3600`);
        return json(res, 200, { ok: true, username });
    }

    // ---------- 当前登录状态 ----------
    if (url === "/api/me" && req.method === "GET")
    {
        const username = currentUser(req);
        if (!username) return json(res, 200, { username: null, avatar: null, points: 0 });

        const data = loadData();
        const user = data.users.find((u) => u.username === username);

        // 每天第一次打开网站也算"每日登录"，在这里补发，避免只靠登录接口会漏
        if (user && grantLoginBonus(user) > 0) saveData(data);

        return json(res, 200, {
            username,
            avatar: avatarUrl(username),
            points: user ? (user.points || 0) : 0,
        });
    }

    // ---------- 个人中心（需登录） ----------
    if (url === "/api/profile" && req.method === "GET")
    {
        const username = currentUser(req);
        if (!username) return json(res, 401, { error: "请先登录" });

        const data = loadData();
        const user = data.users.find((u) => u.username === username);
        if (!user) return json(res, 404, { error: "账号不存在" });

        if (grantLoginBonus(user) > 0) saveData(data);

        const today = todayKey();
        return json(res, 200, {
            username: user.username,
            email: user.email || "",
            avatar: avatarUrl(username),
            points: user.points || 0,
            createdAt: user.createdAt,
            tasks: {
                login: { done: user.lastLoginBonus === today, reward: 100 },
                comment: { done: user.lastCommentBonus === today, reward: 20 },
            },
        });
    }

    // ---------- 积分商店：商品列表（需登录） ----------
    if (url === "/api/shop" && req.method === "GET")
    {
        const username = currentUser(req);
        if (!username) return json(res, 401, { error: "请先登录" });

        const user = loadData().users.find((u) => u.username === username);
        return json(res, 200, {
            points: user ? (user.points || 0) : 0,
            items: shopPayload(user),
        });
    }

    // ---------- 兑换商品：扣积分并记账（需登录） ----------
    if (url === "/api/shop/buy" && req.method === "POST")
    {
        const username = currentUser(req);
        if (!username) return json(res, 401, { error: "请先登录" });

        const { id } = await readBody(req);
        const item = SHOP_ITEMS.find((i) => i.id === id);
        if (!item) return json(res, 404, { error: "没有这个商品" });

        const data = loadData();
        const user = data.users.find((u) => u.username === username);
        if (!user) return json(res, 404, { error: "账号不存在" });

        user.purchases = user.purchases || [];
        if (user.purchases.indexOf(item.id) >= 0)
        {
            return json(res, 409, { error: "已经兑换过了，直接下载就行" });
        }

        const points = user.points || 0;
        if (points < item.price)
        {
            return json(res, 400, { error: "积分不够，还差 " + (item.price - points) + " 分" });
        }

        user.points = points - item.price;
        user.purchases.push(item.id);
        saveData(data);

        return json(res, 200, { ok: true, points: user.points });
    }

    // ---------- 下载安装包：必须登录且已兑换 ----------
    if (url === "/api/shop/download" && req.method === "GET")
    {
        const username = currentUser(req);
        if (!username) return json(res, 401, { error: "请先登录" });

        const query = new URLSearchParams((req.url || "").split("?")[1] || "");
        const item = SHOP_ITEMS.find((i) => i.id === query.get("id"));
        const file = item ? item.files.find((f) => f.key === query.get("key")) : null;
        if (!item || !file) return json(res, 404, { error: "没有这个文件" });

        const user = loadData().users.find((u) => u.username === username);
        if (!user || (user.purchases || []).indexOf(item.id) < 0)
        {
            return json(res, 403, { error: "还没有兑换这个软件" });
        }

        const full = path.join(DOWNLOAD_DIR, file.name);
        if (!fs.existsSync(full)) return json(res, 404, { error: "安装包不存在" });

        res.writeHead(200, {
            "Content-Type": "application/octet-stream",
            "Content-Length": fs.statSync(full).size,
            "Content-Disposition": "attachment; filename=\"" + file.name + "\"",
        });
        return fs.createReadStream(full).pipe(res);
    }

    // ---------- 上传头像（需登录，只收 PNG） ----------
    if (url === "/api/avatar" && req.method === "POST")
    {
        const username = currentUser(req);
        if (!username) return json(res, 401, { error: "请先登录" });

        const body = await readBody(req);
        // 前端把图片裁好、转成一段 base64 文本发过来，形如 data:image/png;base64,xxxx
        const matched = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(body.dataUrl || "");
        if (!matched) return json(res, 400, { error: "图片格式不对，请重新选一张" });

        const buffer = Buffer.from(matched[1], "base64");
        if (buffer.length > 300 * 1024)
        {
            return json(res, 400, { error: "图片太大，换一张小点的" });
        }

        fs.writeFileSync(avatarPath(username), buffer);
        return json(res, 200, { ok: true, avatar: avatarUrl(username) });
    }

    // ---------- 退出 ----------
    if (url === "/api/logout" && req.method === "POST")
    {
        const cookie = req.headers.cookie || "";
        const matched = cookie.match(/sid=([^;]+)/);
        if (matched) sessions.delete(matched[1]);
        res.setHeader("Set-Cookie", "sid=; HttpOnly; Path=/; Max-Age=0");
        return json(res, 200, { ok: true });
    }

    // ---------- 读评论（按页面隔离：?page=/pages/boss.html） ----------
    if (url === "/api/comments" && req.method === "GET")
    {
        const page = (req.url.split("page=")[1] || "").replace(/&.*$/, "");
        const data = loadData();
        const list = page
            ? data.comments.filter((c) => c.page === decodeURIComponent(page))
            : data.comments;

        // 每条评论补上作者头像地址，前端直接拿来显示
        const withAvatar = list.map((c) => Object.assign({}, c, { avatar: avatarUrl(c.username) }));
        return json(res, 200, withAvatar.slice(-50).reverse());
    }

    // ---------- 发评论（需登录，带页面标识） ----------
    if (url === "/api/comments" && req.method === "POST")
    {
        const username = currentUser(req);
        if (!username) return json(res, 401, { error: "请先登录" });

        const { content, page } = await readBody(req);
        if (!content || !content.trim()) return json(res, 400, { error: "内容不能为空" });
        if (content.length > 200) return json(res, 400, { error: "内容太长（最多 200 字）" });

        const data = loadData();
        data.comments.push({
            username,
            content: content.trim(),
            page: page || "/",
            createdAt: Date.now(),
        });

        // 每日首次发评论，送 20 积分
        const author = data.users.find((u) => u.username === username);
        const bonus = author ? grantCommentBonus(author) : 0;

        saveData(data);

        return json(res, 200, { ok: true, bonus });
    }

    // ---------- 头像图片（/avatars/xxx.png） ----------
    if (url.startsWith("/avatars/"))
    {
        // basename 只取最后一段文件名，挡掉 ../ 之类想读别处文件的写法
        const file = path.join(AVATAR_DIR, path.basename(url));
        if (!fs.existsSync(file) || !fs.statSync(file).isFile())
        {
            return json(res, 404, { error: "没有这张图" });
        }
        res.writeHead(200, { "Content-Type": "image/png" });
        return fs.createReadStream(file).pipe(res);
    }

    // ---------- 静态文件 ----------
    let filePath = url === "/" ? "/index.html" : url;
    filePath = path.join(ROOT, filePath);

    // 防止用 ../ 读到网站目录之外的文件
    if (!filePath.startsWith(ROOT)) return json(res, 403, { error: "禁止访问" });

    // 禁止把后端的 server 目录当成静态资源发出去
    // 里面有：密码哈希、SMTP 授权码、https 私钥、积分数据
    // 用 toLowerCase 是因为 macOS 文件系统默认不区分大小写，/SERVER/ 也能读到
    const lowerPath = filePath.toLowerCase();
    const lowerServer = __dirname.toLowerCase();
    if (lowerPath === lowerServer || lowerPath.startsWith(lowerServer + path.sep))
    {
        return json(res, 403, { error: "禁止访问" });
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile())
    {
        const ext = path.extname(filePath);
        const types = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".jpg": "image/jpeg",
            ".png": "image/png",
            ".svg": "image/svg+xml",
            ".mp4": "video/mp4",
            ".md": "text/plain; charset=utf-8",
        };
        const type = types[ext] || "application/octet-stream";
        const size = fs.statSync(filePath).size;
        const range = req.headers.range;

        // 浏览器播放视频时会"分段取数据"（发 Range 请求头）
        // 服务器必须回 206 + 对应的字节片段，否则 Safari 会直接判定"播不了"
        if (range && /^bytes=\d*-\d*$/.test(range.trim()))
        {
            const parts = range.replace(/bytes=/, "").trim().split("-");
            let start = parts[0] ? parseInt(parts[0], 10) : 0;
            let end = parts[1] ? parseInt(parts[1], 10) : size - 1;

            if (isNaN(start) || start < 0) start = 0;
            if (isNaN(end) || end >= size) end = size - 1;

            // 区间不合法：告诉浏览器"你要的范围不存在"
            if (start > end)
            {
                res.writeHead(416, { "Content-Range": `bytes */${size}` });
                return res.end();
            }

            res.writeHead(206,
            {
                "Content-Type": type,
                "Content-Range": `bytes ${start}-${end}/${size}`,
                "Accept-Ranges": "bytes",
                "Content-Length": end - start + 1,
            });
            // 只读这一段，边读边发，不用把整个文件塞进内存
            return fs.createReadStream(filePath, { start, end }).pipe(res);
        }

        // 普通请求：整份发出，但要声明"我支持分段"，浏览器才知道后面可以拖进度条
        res.writeHead(200,
        {
            "Content-Type": type,
            "Accept-Ranges": "bytes",
            "Content-Length": size,
        });
        return fs.createReadStream(filePath).pipe(res);
    }

    json(res, 404, { error: "找不到这个地址" });
}

const server = http.createServer(handle);

server.listen(PORT, () =>
{
    console.log(`阿瑞斯日志（带后端）已启动： http://localhost:${PORT}`);
});

// ---------- 加密通道 ----------
// 同目录下有 key.pem 和 cert.pem 才开启，没有就只跑 HTTP
const HTTPS_PORT = 3443;
try
{
    const key = fs.readFileSync(path.join(__dirname, "key.pem"));
    const cert = fs.readFileSync(path.join(__dirname, "cert.pem"));
    https.createServer({ key, cert }, handle).listen(HTTPS_PORT, () =>
    {
        console.log(`加密通道已启动： https://localhost:${HTTPS_PORT}`);
    });
}
catch (err)
{
    console.log(`加密通道未开启（缺证书）：${err.message}`);
}
