const $ = (id) => document.getElementById(id);
const cvs = $("art");
const N = cvs.width;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const names = { star: "星星", plush: "暖绒", classic: "经典", badge: "迷你" };
const notes = {
	star: "金星和红帽的反差大，缩成聊天头像也很显眼。",
	plush: "绒边有暖色高光，搭配逆光照片更自然。",
	classic: "白绒边配深色描线，适合线条清楚的头像。",
	badge: "小帽子占的地方少，适合别在发梢或原来的帽檐旁。",
};
const imgs = {};
let photo;
let faces = [];
let isDemo = true;
let chosen = 0;
let active = 0;
let movePhoto = false;
let before = false;
let choices = [];
let uploadId = 0;
let busy = true;
let msgTimer;
const touch = new Map();
const item = () => choices[chosen];
const current = () => item().hats[active];
const say = (msg) => {
	$("toast").textContent = msg;
	$("toast").hidden = false;
	clearTimeout(msgTimer);
	msgTimer = setTimeout(() => {
		$("toast").hidden = true;
	}, 3200);
};
const load = (src) =>
	new Promise((res, rej) => {
		const i = new Image();
		i.onload = () => res(i);
		i.onerror = () => rej(new Error("无法读取这张照片，请换用 JPG 或 PNG。"));
		i.src = src;
	});
const setOn = (el, v) => {
	el.classList.toggle("on", v);
	el.setAttribute("aria-pressed", String(v));
};
function defaults(id) {
	const f = faces[0];
	const side = id === 1;
	let h = side
		? { x: 0.69, y: 0.185, w: 0.32, a: 19, style: "badge", flip: true }
		: { x: 0.46, y: 0.205, w: 0.62, a: -5, style: "star", flip: false };
	if (isDemo) {
		h = side
			? { x: 0.73, y: 0.177, w: 0.295, a: 19, style: "badge", flip: true }
			: { x: 0.458, y: 0.186, w: 0.534, a: -6, style: "star", flip: false };
	} else if (f) {
		const w = clamp(f.w * (side ? 0.72 : 1.42), 0.15, side ? 0.45 : 0.9);
		h = {
			...h,
			w,
			x: clamp(f.x + f.w * (side ? 0.35 : -0.08), w * 0.43, 1 - w * 0.43),
			y: clamp(f.y + 0.11 * f.w - w * 0.235, w * 0.29 + 0.02, 0.84),
		};
	}
	return { hats: [h], zoom: 1, dx: 0, dy: 0, edited: false };
}
let manual;
let designs;
let originals;
let running;
function prepare() {
	cancelAI();
	designs = originals = null;
	choices = [defaults(0), defaults(1)];
	chosen = 0;
	active = 0;
	busy = false;
	movePhoto = false;
	before = false;
	touch.clear();
	manual = choices;
	$("choose").textContent = isDemo ? "从相册选一张头像" : "换张照片";
	$("notice").textContent =
		!isDemo && !faces.length ? "未自动定位，请把帽子拖到合适的位置。" : "";
	ui();
}
function photoBox(s, source) {
	const scale = (N / Math.min(source.width, source.height)) * s.zoom;
	const w = source.width * scale;
	const h = source.height * scale;
	s.dx = clamp(s.dx, -Math.abs(w - N) / (2 * N), Math.abs(w - N) / (2 * N));
	s.dy = clamp(s.dy, -Math.abs(h - N) / (2 * N), Math.abs(h - N) / (2 * N));
	return [(N - w) / 2 + s.dx * N, (N - h) / 2 + s.dy * N, w, h];
}
function draw(original = false, s = item(), ctx = cvs.getContext("2d")) {
	if (!photo || !choices.length) return;
	const source = s.crop || photo;
	const box = photoBox(s, source);
	ctx.fillStyle = "#f8eee0";
	ctx.fillRect(0, 0, N, N);
	ctx.imageSmoothingQuality = "high";
	if (s.zoom < 1) {
		const size = (N / Math.min(source.width, source.height)) * 1.13;
		const w = source.width * size;
		const h = source.height * size;
		ctx.save();
		ctx.filter = "blur(24px)";
		ctx.drawImage(source, (N - w) / 2, (N - h) / 2, w, h);
		ctx.restore();
	}
	ctx.drawImage(source, ...box);
	if (original) return;
	for (const h of s.hats) {
		const img = imgs[h.style];
		const w = h.w * N;
		const t = (w * img.height) / img.width;
		ctx.save();
		ctx.translate(h.x * N, h.y * N);
		ctx.rotate((h.a * Math.PI) / 180);
		if (h.flip) ctx.scale(-1, 1);
		ctx.shadowColor = "rgba(48,20,21,.30)";
		ctx.shadowOffsetY = w * 0.016;
		ctx.shadowBlur = w * 0.019;
		ctx.drawImage(img, -w / 2, -t / 2, w, t);
		ctx.restore();
	}
}
function ui() {
	const b = item();
	const h = current();
	const ai = choices === designs;
	$("ai").disabled = busy && !running;
	$("ai").setAttribute("aria-busy", String(!!running));
	$("aiLabel").textContent = running
		? "取消试戴"
		: designs
			? "AI 重新试戴"
			: "AI 智能试戴";
	$("aiHint").textContent = running ? "" : "一次设计两款";
	$("switchMode").hidden = !designs;
	$("switchMode").textContent = ai ? "回到手动" : "查看 AI 款";
	$("mode").textContent = ai ? "AI 试戴结果" : "选个戴法";
	$("tag").textContent = ai
		? b.edited
			? "AI 款 · 已微调"
			: "AI 智能试戴"
		: isDemo
			? "试戴示例"
			: faces.length
				? "已按人脸试戴"
				: "手动试戴";
	document
		.querySelectorAll(".controls button,.controls input,#compare")
		.forEach((el) => {
			el.disabled = busy;
		});
	$("save").disabled = busy;
	$("angleLine").hidden = movePhoto;
	$("hint").textContent = movePhoto ? "双指缩放照片" : "双指可缩放、旋转";
	$("cue").textContent = movePhoto
		? "拖动照片"
		: b.hats.length > 1
			? "点选并拖动帽子"
			: "拖动帽子";
	$("selected").textContent =
		b.hats.length > 1 ? `当前第 ${active + 1} / ${b.hats.length} 顶` : "";
	$("compare").textContent = before ? "看效果" : "看原图";
	$("compare").setAttribute("aria-pressed", String(before));
	$("target").textContent = movePhoto ? "移动帽子" : "移动照片";
	setOn($("target"), movePhoto);
	$("flip").disabled = busy || movePhoto;
	$("del").disabled = busy || b.hats.length === 1 || movePhoto;
	$("add").disabled = busy || b.hats.length >= 5;
	document.querySelectorAll(".edition button").forEach((el, i) => {
		el.textContent = ai
			? `方案${i ? "二" : "一"} · ${names[choices[i].hats[0].style]}`
			: i
				? "斜戴 · 小巧款"
				: "正戴 · 主角款";
		setOn(el, i === chosen);
	});
	document.querySelectorAll("#styles button").forEach((el) => {
		setOn(el, el.dataset.style === h.style);
	});
	$("sizeLabel").textContent = movePhoto ? "照片" : "大小";
	$("size").min = movePhoto ? 64 : 3;
	$("size").max = movePhoto ? 240 : 125;
	$("size").value = Math.round((movePhoto ? b.zoom : h.w) * 100);
	$("amount").textContent = `${$("size").value}%`;
	$("angle").value = h.a;
	$("degrees").textContent = `${Math.round(h.a)}°`;
	$("why").dataset.ai = String(ai);
	$("why").textContent = ai
		? (b.edited ? "原方案思路 · " : "") + b.reason
		: notes[h.style] +
			(b.edited
				? ""
				: chosen
					? " 试试把它移到一侧。"
					: " 帽顶不够放时，点「移动照片」再缩小。");
	$("steps").replaceChildren();
	const stages = [
		isDemo
			? "用站内的柴犬头像试戴。"
			: `已在本机读取 ${photo.width} × ${photo.height} 的照片。`,
		(ai
			? b.reviewed
				? "智谱 AI 已按两张预览复查。"
				: "已生成初稿，未完成复查。"
			: faces.length
				? "以最大人脸估算初始位置。"
				: isDemo
					? "柴犬示例使用预设位置。"
					: "使用默认位置，可手动对齐。") +
			"照片缩放至 " +
			Math.round(b.zoom * 100) +
			"%。",
		"已叠加 " +
			b.hats.length +
			" 顶帽子，当前款为「" +
			names[h.style] +
			"」，角度 " +
			Math.round(h.a) +
			"°。",
	];
	for (const s of stages) {
		const li = document.createElement("li");
		li.textContent = s;
		$("steps").append(li);
	}
	draw(before);
}
function change(fn) {
	if (busy) return;
	before = false;
	item().edited = true;
	fn();
	ui();
}
async function detect(img) {
	if (!("FaceDetector" in window)) return [];
	try {
		const fd = new FaceDetector({ fastMode: true, maxDetectedFaces: 5 });
		const f = await Promise.race([
			fd.detect(img),
			new Promise((resolve) => setTimeout(() => resolve([]), 1700)),
		]);
		const n = Math.min(img.width, img.height);
		return f
			.map((o) => o.boundingBox)
			.map((o) => ({
				x: (o.x + o.width / 2 - (img.width - n) / 2) / n,
				y: (o.y - (img.height - n) / 2) / n,
				w: o.width / n,
			}))
			.filter((o) => o.x > 0 && o.x < 1 && o.y > 0 && o.y < 1)
			.sort((a, b) => b.w - a.w);
	} catch {
		return [];
	}
}
function canvas(w = N, h = w) {
	const c = document.createElement("canvas");
	c.width = w;
	c.height = h;
	return c;
}
function reference(crop) {
	const c = canvas(640, 780);
	const g = c.getContext("2d");
	g.fillStyle = "#fffaf3";
	g.fillRect(0, 0, c.width, c.height);
	g.drawImage(crop, 0, 0, 640, 640);
	g.font = "bold 13px sans-serif";
	for (let i = 0; i < 10; i++) {
		const p = 64 * i;
		g.fillStyle = "#17201f50";
		g.fillRect(p, 0, 1, 640);
		g.fillRect(0, p, 640, 1);
		g.strokeStyle = "#000";
		g.lineWidth = 2;
		g.fillStyle = "white";
		for (const [x, y] of [
			[p + 3, 15],
			[3, p + 15],
		]) {
			g.strokeText((i / 10).toFixed(1), x, y);
			g.fillText((i / 10).toFixed(1), x, y);
		}
	}
	["badge", "classic", "plush", "star"].forEach((style, i) => {
		const im = imgs[style];
		const k = Math.min(146 / im.width, 104 / im.height);
		const w = im.width * k;
		const h = im.height * k;
		g.drawImage(im, 160 * i + (160 - w) / 2, 646 + (104 - h) / 2, w, h);
		g.fillStyle = "#173e33";
		g.textAlign = "center";
		g.fillText(style, 160 * i + 80, 770);
	});
	return c.toDataURL("image/jpeg", 0.8);
}
function designFromPlan({ top, reason, hats }, crop, reviewed) {
	const zoom = 1 / (1 + top);
	const margin = (1 - zoom) / 2;
	// The model rotates around the brim. The editor rotates around the image center.
	return {
		crop,
		zoom,
		dx: 0,
		dy: margin,
		edited: false,
		reason,
		reviewed,
		hats: hats.map(({ style, x, y, width, angle, flip }) => {
			const w = width * zoom;
			const half = (w * imgs[style].height) / imgs[style].width / 2;
			const rad = (angle * Math.PI) / 180;
			return {
				style,
				w,
				a: angle,
				flip,
				x: margin + x * zoom + half * Math.sin(rad),
				y: 2 * margin + y * zoom - half * Math.cos(rad),
			};
		}),
	};
}
function copyDesign(d) {
	return { ...d, hats: d.hats.map((h) => ({ ...h })) };
}
function preview(d) {
	const temp = canvas();
	const small = canvas(384);
	draw(false, d, temp.getContext("2d"));
	small.getContext("2d").drawImage(temp, 0, 0, 384, 384);
	return small.toDataURL("image/jpeg", 0.8);
}
function showMode(set) {
	choices = set;
	chosen = active = 0;
	before = movePhoto = false;
	touch.clear();
	ui();
}
function notice(msg, state = "progress") {
	$("notice").dataset.state = state;
	$("notice").textContent = msg;
}
function cancelAI() {
	if (!running) return;
	running.abort();
	running = null;
	busy = false;
	notice("已取消，保留原来的戴法。");
	ui();
}
async function requestAI(path, body, flow) {
	const timer = setTimeout(() => flow.abort(), 40000);
	try {
		const response = await fetch(`/api/santa/${path}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
			signal: flow.signal,
			redirect: "error",
		});
		const data = await response.json();
		if (!response.ok) throw Error(data.error);
		return data;
	} finally {
		clearTimeout(timer);
	}
}
async function tryOn() {
	if (busy) return;
	if (
		!window.confirm(
			"同意将当前方形头像的缩略图和两张试戴预览通过本站发给智谱 AI 吗？原文件留在本机。取消后仍可手动试戴。",
		)
	)
		return;
	const flow = new AbortController();
	running = flow;
	busy = true;
	touch.clear();
	before = false;
	ui();
	notice("正在看头像，挑选帽子和位置…");
	try {
		const crop = canvas();
		draw(true, item(), crop.getContext("2d"));
		const image = reference(crop);
		const { variants, ticket } = await requestAI("plan", { image }, flow);
		if (flow !== running) return;
		let results = variants.map((v) => designFromPlan(v, crop, false));
		const previews = results.map(preview);
		draw(false, results[0]);
		$("tag").textContent = "AI 初稿";
		notice("两款已合成，正在检查帽檐位置和遮挡…");
		try {
			const checked = await requestAI(
				"review",
				{ image, ticket, variants, previews },
				flow,
			);
			if (flow !== running) return;
			results = checked.variants.map((v) => designFromPlan(v, crop, true));
			notice("两款已复查。切换看看，也可以继续拖动微调。");
		} catch {
			if (flow !== running) return;
			notice("复查没完成，已保留两款初稿，可以手动微调。", "warning");
		}
		originals = results;
		designs = results.map(copyDesign);
		showMode(designs);
		cvs.scrollIntoView({ block: "nearest" });
	} catch (e) {
		if (flow !== running) return;
		const messages = {
			minute: "试戴有点频繁，一分钟后再试吧。",
			daily: "今天的 AI 名额已用完，北京时间零点恢复。",
			unavailable: "AI 暂未开放。",
			input: "缩略图处理失败，请换张图试试。",
		};
		notice(
			`${messages[e.message] || "这次 AI 试戴没成功。"}仍可手动试戴。`,
			"warning",
		);
	} finally {
		if (flow === running) {
			running = null;
			busy = false;
			ui();
		}
	}
}

function initControls() {
	$("ai").onclick = () => (running ? cancelAI() : tryOn());
	$("switchMode").onclick = () => {
		if (busy || !designs) return;
		showMode(choices === designs ? manual : designs);
		$("notice").textContent = "";
	};
	for (const [k, v] of Object.entries(names)) {
		const el = document.createElement("button");
		const im = new Image();
		im.alt = "";
		im.src = files[k];
		el.dataset.style = k;
		el.append(im, v);
		$("styles").append(el);
		el.onclick = () =>
			change(() => {
				movePhoto = false;
				const h = current();
				const old = imgs[h.style];
				const base = h.y + ((h.w * old.height) / old.width) * 0.5;
				h.style = k;
				const ratio = imgs[k].height / imgs[k].width;
				h.w = Math.min(
					h.w,
					(base - 0.015) / ratio > 0
						? Math.max(0.09, (base - 0.015) / ratio)
						: h.w,
				);
				h.y = clamp(base - h.w * ratio * 0.5, 0.02, 0.97);
			});
	}
	document.querySelectorAll(".edition button").forEach((b) => {
		b.onclick = () => {
			if (busy) return;
			chosen = +b.dataset.id;
			active = 0;
			movePhoto = before = false;
			ui();
		};
	});
	$("size").oninput = (e) =>
		change(() => {
			if (movePhoto) item().zoom = e.target.value / 100;
			else current().w = e.target.value / 100;
		});
	$("angle").oninput = (e) =>
		change(() => {
			current().a = +e.target.value;
		});
	$("flip").onclick = () =>
		change(() => {
			current().flip = !current().flip;
		});
	$("target").onclick = () => {
		if (busy) return;
		movePhoto = !movePhoto;
		before = false;
		ui();
	};
	$("add").onclick = () =>
		change(() => {
			movePhoto = false;
			const count = item().hats.length;
			item().hats.push({
				x: count % 2 ? 0.72 : 0.27,
				y: count > 2 ? 0.64 : 0.43,
				w: 0.22,
				a: count % 2 ? 14 : -14,
				flip: count % 2 === 1,
				style: "badge",
			});
			active = count;
		});
	$("del").onclick = () =>
		change(() => {
			if (item().hats.length > 1) {
				item().hats.splice(active, 1);
				active = 0;
			}
		});
	$("reset").onclick = () => {
		if (busy) return;
		choices[chosen] =
			choices === designs ? copyDesign(originals[chosen]) : defaults(chosen);
		before = movePhoto = false;
		active = 0;
		ui();
	};
	$("compare").onclick = () => {
		if (busy) return;
		before = !before;
		ui();
	};
	$("example").onclick = () => {
		if (!imgs.demo) return;
		uploadId++;
		isDemo = true;
		faces = [];
		photo = imgs.demo;
		prepare();
	};
	$("pick").onchange = async (e) => {
		const file = e.target.files[0];
		if (!file) return;
		e.target.value = "";
		cancelAI();
		const id = ++uploadId;
		touch.clear();
		if (file.size > 32 * 1024 * 1024) {
			busy = false;
			ui();
			$("notice").textContent = "";
			say("图片超过 32 MB，请换张小一点的照片。");
			return;
		}
		busy = true;
		ui();
		$("notice").textContent = "正在本机读取照片…";
		let url;
		try {
			url = URL.createObjectURL(file);
			const im = await load(url);
			if (id !== uploadId) return;
			if (im.width * im.height > 48000000 || Math.min(im.width, im.height) < 32)
				throw Error("请换一张尺寸合适的照片。");
			$("notice").textContent = "正在裁成方图，准备两个戴法…";
			const found = await detect(im);
			if (id !== uploadId) return;
			photo = im;
			isDemo = false;
			faces = found;
			prepare();
			cvs.scrollIntoView({ block: "nearest" });
		} catch (err) {
			if (id === uploadId) {
				$("notice").textContent = err.message;
				busy = false;
				ui();
			}
		} finally {
			if (url) URL.revokeObjectURL(url);
		}
	};
	$("share").onclick = async () => {
		const url = "https://xjtuzfw.top/santa/";
		try {
			if (navigator.share)
				await navigator.share({ title: "圣诞帽研究所", url });
			else if (navigator.clipboard) {
				await navigator.clipboard.writeText(url);
				say("已复制页面链接，不含照片");
			} else window.prompt("复制页面链接给朋友", url);
		} catch (e) {
			if (e.name !== "AbortError") window.prompt("复制页面链接给朋友", url);
		}
	};
	$("save").onclick = () => {
		if (busy) return;
		before = false;
		ui();
		const img = cvs.toDataURL("image/png");
		$("download").href = img;
		$("result").src = img;
		$("modal").hidden = false;
		$("close").focus();
	};
	$("close").onclick = () => {
		$("modal").hidden = true;
		$("result").removeAttribute("src");
		$("download").removeAttribute("href");
		$("save").focus();
	};
	$("modal").onclick = (e) => {
		if (e.target === $("modal")) $("close").click();
	};
	document.addEventListener("keydown", (e) => {
		if (e.key === "Escape" && !$("modal").hidden) $("close").click();
	});
}
const ptr = (e) => {
	const b = cvs.getBoundingClientRect();
	return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
};
function geometry() {
	const [a, b] = [...touch.values()];
	if (!b) return { x: a[0], y: a[1], dist: 0, angle: 0 };
	return {
		x: (a[0] + b[0]) / 2,
		y: (a[1] + b[1]) / 2,
		dist: Math.hypot(b[0] - a[0], b[1] - a[1]),
		angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
	};
}
cvs.onpointerdown = (e) => {
	if (busy || touch.size >= 2) return;
	const [x, y] = ptr(e);
	if (!touch.size && !movePhoto) {
		let best = Number.POSITIVE_INFINITY;
		item().hats.forEach((h, i) => {
			const dist = Math.hypot(x - h.x, y - h.y) / h.w;
			if (dist < best) {
				best = dist;
				active = i;
			}
		});
	}
	before = false;
	cvs.setPointerCapture(e.pointerId);
	touch.set(e.pointerId, [x, y]);
	ui();
};
cvs.onpointermove = (e) => {
	if (!touch.has(e.pointerId) || busy) return;
	const old = geometry();
	touch.set(e.pointerId, ptr(e));
	const next = geometry();
	const dx = next.x - old.x;
	const dy = next.y - old.y;
	const mult = old.dist > 0.015 ? next.dist / old.dist : 1;
	const h = current();
	const s = item();
	s.edited = true;
	if (movePhoto) {
		s.dx += dx;
		s.dy += dy;
		s.zoom = clamp(s.zoom * mult, 0.64, 2.4);
	} else {
		h.x = clamp(h.x + dx, 0, 1);
		h.y = clamp(h.y + dy, 0, 1);
		h.w = clamp(h.w * mult, 0.03, 1.25);
		const da = next.angle - old.angle;
		h.a = clamp(
			h.a + (Math.atan2(Math.sin(da), Math.cos(da)) * 180) / Math.PI,
			-75,
			75,
		);
	}
	draw();
};
cvs.onpointerup =
	cvs.onlostpointercapture =
	cvs.onpointercancel =
		(e) => {
			if (touch.delete(e.pointerId)) ui();
		};
async function boot() {
	$("pick").disabled = true;
	$("save").disabled = true;
	await Promise.all(
		Object.keys(files).map(async (k) => {
			imgs[k] = await load(files[k]);
		}),
	);
	photo = imgs.demo;
	initControls();
	prepare();
	$("pick").disabled = false;
}
boot().catch(() => {
	$("notice").textContent = "帽子素材加载失败，请刷新或换个浏览器试试。";
});
