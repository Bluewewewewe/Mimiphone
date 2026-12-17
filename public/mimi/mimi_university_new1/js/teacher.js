// 教师管理功能
function isFollowed(teacherId) {
    const flags = getFlags(FOLLOW_FLAGS_KEY);
    return !!flags[teacherId];
}
function updateFollowUI() {
    if (!currentTeacherId) return;
    const count = followCounts[currentTeacherId] || 0;
    const btn = document.getElementById("teacherFollowBtn");
    if (btn) btn.innerText = (isFollowed(currentTeacherId) ? "已关注" : "关注") + ` (${count})`;
    const btnDetail = document.getElementById("followBtn");
    if (btnDetail) btnDetail.innerText = (isFollowed(currentTeacherId) ? "已关注" : "关注并订阅") + ` (${count})`;
}
function toggleFollowTeacherById(teacherId) {
    const flags = getFlags(FOLLOW_FLAGS_KEY);
    if (flags[teacherId]) {
        followCounts[teacherId] = Math.max(0, (followCounts[teacherId] || 1) - 1);
        removeFlag(FOLLOW_FLAGS_KEY, teacherId);
    } else {
        followCounts[teacherId] = (followCounts[teacherId] || 0) + 1;
        setFlag(FOLLOW_FLAGS_KEY, teacherId, true);
    }
    saveAll();
    updateFollowUI();
    renderRanks("week");
}
function toggleFollowTeacher() {
    if (!currentTeacherId) return;
    toggleFollowTeacherById(currentTeacherId);
}
function toggleFollowFromDetail() {
    if (!currentTeacherId) return;
    toggleFollowTeacherById(currentTeacherId);
}

function renderTeachers() {
    const g = document.getElementById("teacherGrid");
    g.innerHTML = "";
    const keyword = teacherSearchKey.trim().toLowerCase();
    let list = teachers.filter(t => {
        if (!isAdmin && t.hidden) return false;
        const inCat = (currentCategory === "全部" || t.category === currentCategory);
        if (!inCat) return false;
        if (!keyword) return true;
        const text = [t.name, t.sub, t.category, t.signature].join(" ").toLowerCase();
        return text.includes(keyword);
    });
    list.sort((a, b) => (a.name || "").localeCompare((b.name || ""), "zh-Hans-CN"));
    list.forEach(t => {
        const links = (t.links || []).map(l => `<div class="social-item"><span>${l.label}</span></div>`).join("");
        const catSelect = isAdmin ? `<select onchange="setTeacherCategory('${t.id}', this.value)">${teacherCategories.map(c => `<option value="${c}" ${t.category===c?'selected':''}>${c}</option>`).join("")}</select>` : "";
        const hideBtn = isAdmin ? `<button onclick="toggleTeacherHidden('${t.id}')" class="btn-ui-tag-del">${t.hidden ? "取消隐藏" : "隐藏"}</button>` : "";
        g.innerHTML += `<div class="teacher-card">
            <div class="avatar-circle" onclick="openTeacherModal('${t.id}')" style="background-image:url(${t.ava})"></div>
            <b onclick="openTeacherModal('${t.id}')">${t.name}</b>
            <p style="font-size:12px;color:var(--primary-dark)">${t.sub}</p>
            <div class="social-display-list">${links}</div>
            <div style="font-size:11px;color:#666; margin-top:6px;">分类：${t.category || "未分类"} ${t.hidden ? "· 已隐藏" : ""}</div>
            ${isAdmin && t.owner ? `<div style="font-size:11px;color:#999; margin-top:2px;">绑定账号：${t.owner}</div>` : ""}
            ${isAdmin ? `<div style="margin-top:8px; display:flex; gap:6px; align-items:center;">${catSelect}${hideBtn}${delTConfirmId === t.id ? `<button onclick="delT('${t.id}')" class="btn-ui-tag-del" style="background:#e05a5a;color:#fff;">确认删除？</button>` : `<button onclick="delT('${t.id}')" class="btn-ui-tag-del">删除</button>`}</div>` : ""}
        </div>`;
    });
}

function openTeacherModal(id) {
    const t = teachers.find(x => x.id === id);
    if (t && t.hidden && !isAdmin) {
        alert("该老师主页已隐藏");
        return;
    }
    currentTeacherId = id;
    renderTeacherModal();
    document.getElementById("modalTeacher").style.display = "flex";
}
function renderTeacherModal() {
    const t = teachers.find(x => x.id === currentTeacherId);
    if (!t) return;
    document.getElementById("teacherAva").style.backgroundImage = `url(${t.ava})`;
    document.getElementById("teacherName").innerText = t.name;
    document.getElementById("teacherSub").innerText = `${t.sub}${t.category ? " · " + t.category : ""}`;
    const linkWrap = document.getElementById("teacherLinks");
    linkWrap.innerHTML = (t.links || []).map(l => `<a class="teacher-link" href="${l.url}" target="_blank">${l.label}</a>`).join("") || `<div style="color:#999;font-size:11px;">暂无平台链接</div>`;
    document.getElementById("teacherSignature").innerText = t.signature || "";
    const courses = [];
    Object.keys(allWeeks).forEach(weekKey => {
        const rows = allWeeks[weekKey] || [];
        rows.forEach((row, r) => {
            for (let c = 1; c <= 7; c++) {
                const item = row[c];
                if (item && item.name && item.tId === t.id) {
                    courses.push({ week: weekKey, row: r, col: c, time: row[0], name: item.name, seriesName: item.seriesName, seriesSub: item.seriesSub });
                }
            }
        });
    });
    const list = document.getElementById("teacherCourses");
    const rankMap = getCourseRankMap(currentRankMode);
    const now = new Date();
    const upcoming = [];
    const past = [];
    courses.forEach(c => {
        const dt = getCourseDateTime(Number(c.week.replace("week","")), c.col-1, c.time);
        const isPast = dt && dt < now;
        const key = c.seriesName ? `series:${t.id}:${c.seriesName}` : c.name;
        const rank = rankMap[key] || "-";
        const title = `${c.seriesName || c.name}${c.seriesSub ? " · " + c.seriesSub : ""}`;
        const itemHtml = `<div class="teacher-course-item" onclick="jumpToCourse(${c.week.replace('week','')},${c.row},${c.col})">${title} (${c.time}) <span style="color:#888;">排名 #${rank}</span></div>`;
        if (isPast) past.push(itemHtml);
        else upcoming.push(itemHtml);
    });
    list.innerHTML = `
        <div style="margin-bottom:8px;"><b>未播课程</b></div>
        ${upcoming.join("") || "<div style='color:#999;'>暂无未播课程</div>"}
        <div style="margin:12px 0 8px;"><b>历史课程</b></div>
        ${past.join("") || "<div style='color:#999;'>暂无历史课程</div>"}
    `;
    document.getElementById("teacherEditBtn").style.display = ((isTeacher && currentUser && currentUser.teacherId === t.id) || isAdmin) ? "inline-block" : "none";
    // 课程数据（想看/评论）只有老师自己和管理员能看
    const statsBtn = document.getElementById("teacherStatsBtn");
    if (statsBtn) statsBtn.style.display = ((isTeacher && currentUser && currentUser.teacherId === t.id) || isAdmin) ? "inline-block" : "none";
    updateFollowUI();
}
function jumpToCourse(weekNum, row, col) {
    closeM("modalTeacher");
    curWeek = Number(weekNum);
    weekSel.value = String(curWeek);
    renderCalendar();
    showDetail(row, col);
}

function openMyTeacherProfile() {
    if (!currentUser || !currentUser.teacherId) return;
    openTeacherModal(currentUser.teacherId);
}
function editTeacherSelf() {
    const t = teachers.find(x => x.id === currentTeacherId);
    if (!t) return;
    if (!(isAdmin || (isTeacher && currentUser && currentUser.teacherId === t.id))) return;
    openTeacherEditModal(t);
}

function openTeacherEditModal(t) {
    teacherEditAva = t.ava || "";
    document.getElementById("teacherEditAva").style.backgroundImage = `url(${teacherEditAva})`;
    document.getElementById("teacherEditName").value = t.name || "";
    document.getElementById("teacherEditSub").value = t.sub || "";
    document.getElementById("teacherEditSign").value = t.signature || "";
    const catSel = document.getElementById("teacherEditCat");
    const cats = [...teacherCategories, "未分类"];
    catSel.innerHTML = cats.map(c => `<option value="${c}" ${t.category===c?'selected':''}>${c}</option>`).join("");
    if (!t.category) t.category = "未分类";
    catSel.value = t.category;
    const wrap = document.getElementById("teacherEditLinks");
    wrap.innerHTML = "";
    (t.links || []).forEach(l => addTeacherLinkRow(l.label, l.url));
    if ((t.links || []).length === 0) addTeacherLinkRow();
    document.getElementById("modalTeacherEdit").style.display = "flex";
}
function addTeacherLinkRow(label = "", url = "") {
    const wrap = document.getElementById("teacherEditLinks");
    const row = document.createElement("div");
    row.className = "link-row";
    row.innerHTML = `
        <div style="flex:1;">
            <select class="platform-select">
                ${PLATFORM_OPTIONS.map(p => `<option value="${p}" ${p===label?'selected':''}>${p}</option>`).join("")}
            </select>
        </div>
        <input placeholder="链接地址" value="${url}">
        <button class="btn-ui-tag-del">删</button>`;
    row.querySelector("button").onclick = () => row.remove();
    wrap.appendChild(row);
}
function previewTeacherEdit(i) {
    if (i.files && i.files[0]) {
        const r = new FileReader();
        r.onload = (e) => {
            teacherEditAva = e.target.result;
            document.getElementById("teacherEditAva").style.backgroundImage = `url(${teacherEditAva})`;
        };
        r.readAsDataURL(i.files[0]);
    }
}
function saveTeacherProfile() {
    const targetId = isAdmin ? currentTeacherId : currentUser?.teacherId;
    if (!targetId) return;
    const t = teachers.find(x => x.id === targetId);
    if (!t) return;
    t.ava = teacherEditAva;
    t.signature = document.getElementById("teacherEditSign").value.trim();
    t.category = document.getElementById("teacherEditCat").value || t.category;
    const links = [];
    document.querySelectorAll("#teacherEditLinks .link-row").forEach(row => {
        const label = row.querySelector(".platform-select")?.value?.trim();
        const url = row.querySelector("input")?.value?.trim();
        if (label && url) links.push({ label, url });
    });
    t.links = links;
    saveAll();
    renderTeacherModal();
    renderTeachers();
    closeM("modalTeacherEdit");
}

function openTModal() {
    document.getElementById("editTId").value="";
    document.getElementById("tName").value="";
    fillSubOptions();
    document.getElementById("tSub").value="";
    document.getElementById("tOwner").value="";
    document.getElementById("tLinkLabel1").value="";
    document.getElementById("tLinkUrl1").value="";
    document.getElementById("tLinkLabel2").value="";
    document.getElementById("tLinkUrl2").value="";
    document.getElementById("avaPrev").style.backgroundImage="";
    tempAva="";
    document.getElementById("modalT").style.display="flex";
}
function editT(id) {
    const t = teachers.find(x => x.id === id);
    if (!t) return;
    document.getElementById("editTId").value=t.id;
    document.getElementById("tName").value=t.name;
    fillSubOptions();
    document.getElementById("tSub").value=t.sub || "";
    document.getElementById("tOwner").value=t.owner || "";
    document.getElementById("avaPrev").style.backgroundImage=`url(${t.ava})`;
    tempAva=t.ava || "";
    const l1 = t.links?.[0] || {};
    const l2 = t.links?.[1] || {};
    document.getElementById("tLinkLabel1").value=l1.label||"";
    document.getElementById("tLinkUrl1").value=l1.url||"";
    document.getElementById("tLinkLabel2").value=l2.label||"";
    document.getElementById("tLinkUrl2").value=l2.url||"";
    document.getElementById("modalT").style.display="flex";
}
function saveT() {
    const id = document.getElementById("editTId").value;
    const name = document.getElementById("tName").value.trim();
    const sub = document.getElementById("tSub").value.trim();
    if (!name || !sub) return alert("请填写完整姓名和科目");
    const isSelfTeacher = isTeacher && currentUser && currentUser.teacherId === id;
    const existing = teachers.find(x => x.id === id) || {};
    // 绑定账号：填了用户名，这个账号登录后就是这个老师，能改主页、看自己课程数据
    const ownerEl = document.getElementById("tOwner");
    const owner = ownerEl ? ownerEl.value.trim() : "";
    if (owner && teachers.some(x => x.owner === owner && x.id !== id)) {
        return alert(`用户名「${owner}」已经绑定了别的老师档案`);
    }
    const links = [];
    const l1 = document.getElementById("tLinkLabel1").value.trim();
    const u1 = document.getElementById("tLinkUrl1").value.trim();
    const l2 = document.getElementById("tLinkLabel2").value.trim();
    const u2 = document.getElementById("tLinkUrl2").value.trim();
    if (l1 && u1) links.push({ label: l1, url: u1 });
    if (l2 && u2) links.push({ label: l2, url: u2 });
    const data = {
        name,
        sub,
        ava: isSelfTeacher ? tempAva : (existing.ava || ""),
        links: isSelfTeacher ? links : (existing.links || []),
        signature: isSelfTeacher ? (existing.signature || "") : (existing.signature || ""),
        category: existing.category || sub || "默认",
        hidden: typeof existing.hidden === "boolean" ? existing.hidden : false,
        owner
    };
    if (id) {
        const idx = teachers.findIndex(x => x.id === id);
        teachers[idx] = { id, ...data };
    } else {
        teachers.push({ id: "t"+Date.now(), ...data, category: "默认", signature: "" });
    }
    saveAll();
    renderTeachers();
    closeM("modalT");
}

function fillSubOptions() {
    const sel = document.getElementById("tSub");
    if (!sel) return;
    const opts = teacherCategories.length ? teacherCategories : ["默认"];
    sel.innerHTML = `<option value="">请选择科目</option>` + opts.map(c => `<option value="${c}">${c}</option>`).join("");
}
// 删除老师：不用原生 confirm（手机 App 的 webview 会把弹窗吞掉，点了像没反应），
// 改成按钮自己变成「确认删除？」，4 秒内再点一次才真删。
let delTConfirmId = null;
let delTTimer = null;
function delT(id) {
    if (!(isAdmin || isSuper)) return;
    if (delTConfirmId !== id) {
        delTConfirmId = id;
        renderTeachers();
        clearTimeout(delTTimer);
        delTTimer = setTimeout(() => { delTConfirmId = null; renderTeachers(); }, 4000);
        return;
    }
    clearTimeout(delTTimer);
    delTConfirmId = null;
    teachers = teachers.filter(x => x.id !== id);
    Object.keys(allWeeks).forEach(weekKey => {
        const rows = allWeeks[weekKey] || [];
        rows.forEach(row => {
            for (let c = 1; c <= 7; c++) {
                const item = row[c];
                if (item && item.tId === id) {
                    row[c] = {};
                }
            }
        });
    });
    try { saveAll(); } catch (e) { console.warn("删除后保存失败", e); }
    renderTeachers();
    renderCalendar();
    renderRanks(currentRankMode);
}

function toggleTeacherInvite() {
    const roleEl = document.getElementById("rRole");
    const inviteEl = document.getElementById("rInvite");
    if (!roleEl || !inviteEl) return;
    inviteEl.style.display = roleEl.value === "teacher" ? "block" : "none";
}
function generateInviteCode() {
    let code;
    do {
        code = Math.random().toString(36).slice(2, 8).toUpperCase();
    } while (inviteCodes.some(c => normalizeInviteCode(c) === code));
    code = normalizeInviteCode(code);
    inviteCodes.push(code);
    saveAll();
    renderInviteList();
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(code).then(() => {
            alert(`邀请码已生成并复制到剪贴板：${code}`);
        }).catch(() => {
            alert(`邀请码已生成：${code}`);
        });
    } else {
        alert(`邀请码已生成：${code}`);
    }
}
function renderInviteList() {
    const panel = document.getElementById("invitePanel");
    const list = document.getElementById("inviteList");
    // 「+ 新增老师」和「分类管理」这两个按钮在 index.html 里写死 display:none，
    // 之前没有任何脚本去打开它们，管理员进来也看不见，等于根本加不了老师。
    // 在这里按身份开关，管理员和大管理才显示。
    const adminOnly = isAdmin || isSuper;
    ["adminBtnT", "adminCatBtn"].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) btn.style.display = adminOnly ? "inline-block" : "none";
    });
    if (!adminOnly) { panel.style.display = "none"; return; }
    panel.style.display = "block";
    list.innerHTML = inviteCodes.map(c => `<span class="invite-code">${c}</span>`).join("") || "<span style='color:#999;'>暂无邀请码</span>";
}
/* =========================================================
 * 老师身份：账号 ↔ 教师档案 绑定
 * 课程表这边只有用户名（小手机 iframe URL 带过来的 username），没有用户 id，
 * 所以绑定关系直接记在 teachers[].owner 上。登录后按用户名反查，查到就是老师。
 * ========================================================= */
function findTeacherByOwner(username) {
    if (!username) return null;
    return teachers.find(t => t.owner && t.owner === username) || null;
}

function applyTeacherIdentity() {
    const uname = (currentUser && currentUser.name) ? currentUser.name : "";
    const own = findTeacherByOwner(uname);
    isTeacher = !!own;
    if (currentUser) currentUser.teacherId = own ? own.id : null;
    const selfBtn = document.getElementById("teacherSelfBtn");
    if (selfBtn) selfBtn.style.display = own ? "inline-block" : "none";
    renderTeacherApplyEntry();
}

/** 「申请成为老师」入口 + 管理员的待审核面板 */
function renderTeacherApplyEntry() {
    const adminView = isAdmin || isSuper;
    const btn = document.getElementById("applyTeacherBtn");
    if (btn) {
        btn.style.display = (currentUser && currentUser.name && !isTeacher && !adminView) ? "inline-block" : "none";
    }
    const panel = document.getElementById("teacherApplyPanel");
    const list = document.getElementById("teacherApplyList");
    if (!panel || !list) return;
    const pending = teacherApplications || [];
    if (!adminView || pending.length === 0) {
        panel.style.display = "none";
        return;
    }
    panel.style.display = "block";
    list.innerHTML = pending.map(a => `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 0; border-bottom:1px dashed #e3eed2;">
        <div style="font-size:12px; line-height:1.7; min-width:0;">
            <b>${escapeHtml(a.name)}</b> · ${escapeHtml(a.sub)} · 申请人：${escapeHtml(a.user)}<br>
            <span style="color:#666;">${escapeHtml(a.signature || "（没写简介）")}</span>
        </div>
        <div style="display:flex; gap:6px; flex-shrink:0;">
            <button class="btn-ui-primary" style="font-size:11px; padding:4px 10px; width:auto;" onclick="approveTeacherApply('${a.id}')">通过</button>
            <button class="btn-ui-secondary" style="font-size:11px; padding:4px 10px;" onclick="rejectTeacherApply('${a.id}')">拒绝</button>
        </div>
    </div>`).join("");
}

function openTeacherApplyModal() {
    if (!currentUser || !currentUser.name) return alert("请先登录");
    if (isTeacher) return alert("你已经是老师了");
    document.getElementById("taName").value = "";
    document.getElementById("taSign").value = "";
    const sel = document.getElementById("taSub");
    const cats = teacherCategories.length ? teacherCategories : ["默认"];
    sel.innerHTML = cats.map(c => `<option value="${c}">${c}</option>`).join("");
    document.getElementById("modalTeacherApply").style.display = "flex";
}

function submitTeacherApply() {
    if (!currentUser || !currentUser.name) return alert("请先登录");
    const name = document.getElementById("taName").value.trim();
    const sub = document.getElementById("taSub").value;
    if (!name) return alert("请填写老师名");
    if ((teacherApplications || []).some(a => a.user === currentUser.name)) {
        return alert("你已经提交过申请了，等管理员审核就行");
    }
    teacherApplications.push({
        id: "ta" + Date.now(),
        user: currentUser.name,
        name: name,
        sub: sub || "默认",
        signature: document.getElementById("taSign").value.trim(),
        ts: Date.now()
    });
    saveAll();
    closeM("modalTeacherApply");
    alert("申请已提交，管理员通过后刷新页面，你就能看到「我的主页」了");
}

function approveTeacherApply(id) {
    if (!(isAdmin || isSuper)) return;
    const a = (teacherApplications || []).find(x => x.id === id);
    if (!a) return;
    let t = findTeacherByOwner(a.user);
    if (!t) {
        t = {
            id: "t" + Date.now(),
            name: a.name,
            sub: a.sub,
            ava: "",
            links: [],
            signature: a.signature || "",
            category: a.sub || "默认",
            hidden: false,
            owner: a.user
        };
        teachers.push(t);
    }
    teacherApplications = teacherApplications.filter(x => x.id !== id);
    saveAll();
    renderTeachers();
    renderCategoryList();
    renderTeacherApplyEntry();
    alert(`已通过：${a.user} 现在是「${t.name}」的老师了（对方刷新页面生效）`);
}

function rejectTeacherApply(id) {
    if (!(isAdmin || isSuper)) return;
    const a = (teacherApplications || []).find(x => x.id === id);
    if (!a) return;
    if (!confirm(`确认拒绝 ${a.user} 的老师申请？`)) return;
    teacherApplications = teacherApplications.filter(x => x.id !== id);
    saveAll();
    renderTeacherApplyEntry();
}

/* ========== 老师自己的课程数据：想看 / 评论 ========== */
function openTeacherStats() {
    const tid = (currentUser && currentUser.teacherId) || (isAdmin ? currentTeacherId : null);
    if (!tid) return;
    renderTeacherStats(tid);
    document.getElementById("modalTeacherStats").style.display = "flex";
}

function renderTeacherStats(tid) {
    const t = teachers.find(x => x.id === tid);
    const body = document.getElementById("teacherStatsBody");
    const title = document.getElementById("teacherStatsTitle");
    if (!t || !body) return;
    if (title) title.innerText = `${t.name} · 课程数据`;
    const rows = [];
    let totalWant = 0, totalComment = 0;
    Object.keys(allWeeks).forEach(wk => {
        const weekNum = Number(String(wk).replace("week", "")) || 1;
        const data = allWeeks[wk] || [];
        data.forEach((row, r) => {
            for (let c = 1; c <= 7; c++) {
                const item = row[c];
                if (!item || !item.name || item.tId !== tid) continue;
                const want = getWantCount(getWantKeyForItem(item, weekNum, r, c));
                const comments = item.comments || [];
                const commentCount = comments.reduce((n, cm) => n + 1 + ((cm.replies || []).length), 0);
                totalWant += want;
                totalComment += commentCount;
                rows.push({ weekNum, time: row[0] || "", day: weekNames[c - 1], name: item.name, want, commentCount });
            }
        });
    });
    rows.sort((a, b) => (a.weekNum - b.weekNum) || (parseStartMinutes(a.time) - parseStartMinutes(b.time)));
    if (rows.length === 0) {
        body.innerHTML = `<div style="color:#999; font-size:13px;">还没有挂在你名下的课程</div>`;
        return;
    }
    body.innerHTML = `<div style="font-size:12px; color:#666; margin-bottom:10px;">共 ${rows.length} 节课 · 想看 ${totalWant} · 评论 ${totalComment}</div>`
        + rows.map(r => `<div style="display:flex; justify-content:space-between; gap:8px; font-size:12px; padding:8px 0; border-bottom:1px dashed #e3eed2;">
            <span style="min-width:0;">第${r.weekNum}周 ${r.day} ${r.time} · ${escapeHtml(r.name)}</span>
            <span style="flex-shrink:0; color:#555;">想看 ${r.want} · 评论 ${r.commentCount}</span>
        </div>`).join("");
}
