/**
 * 新功能指引（进站弹的翻页教程）
 *
 * 一条 = 一页：上面一张示意图，下面一句话讲清楚怎么用。
 * 用户点完最后一页（或点「跳过」）就记进 localStorage，以后不再自动弹。
 *
 * 想给所有人看：把 GUIDE_ENABLED 改成 true 再发版。
 * 只想预览：网址后面加 ?guide=1，不写 seen，随便刷新都能看。
 */
export const GUIDE_SEEN_KEY = "mimi_feature_guide_20261219";

export const GUIDE_ENABLED = true;

export type GuideArtKind = "role" | "finish" | "board" | "export" | "collection";

export interface GuideStep {
    id: string;
    art: GuideArtKind;
    emoji: string;
    title: string;
    body: string;
}

export const FEATURE_GUIDE: GuideStep[] = [
    {
        id: "role",
        art: "role",
        emoji: "🎭",
        title: "换个角色，点一下就行",
        body: "评论栏左边现在是「🐰 甲钴胺 ▾」这样的角色胶囊，点开就能换角色。楼主还能点「＋ 再建一个角色」，一个人演好几个；普通用户一栋楼一个角色。",
    },
    {
        id: "finish",
        art: "finish",
        emoji: "🏁",
        title: "楼写完了？点一下完结",
        body: "楼主在首楼点「进行中 · 点此完结」，这栋楼就收尾了：不能再发言，标上「已完结」。反悔了？点「已完结 · 点此重启」随时开回来。",
    },
    {
        id: "board",
        art: "board",
        emoji: "🔥",
        title: "已完结榜，按点赞排",
        body: "首页标签条第二个就是「🏁 已完结榜」，里面只有完结的楼，按点赞数从高到低排（评论不算）。楼重启成进行中，就自动退出榜单。",
    },
    {
        id: "export",
        art: "export",
        emoji: "📷",
        title: "整栋楼，一键导出长图",
        body: "帖子右上角「📷 长图」：首楼 + 所有楼层 + 楼中楼一次导出，不用再一页页截图。每张都带楼主帖，一楼和它下面的楼中楼不拆开；超过 50 楼自动分页，多张打包成 zip。",
    },
    {
        id: "collection",
        art: "collection",
        emoji: "📚",
        title: "论坛可以建合集了",
        body: "在论坛发帖选「同人文」板块，会多出一个合集输入框：填个合集名，同一作者的同一个合集名会自动归到一起，点帖子上的 📚 标签就能看全篇。顺便：发帖不用等审核了，发出去就公开。",
    },
];
