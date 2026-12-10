import { loadForumEntry } from "./adapters/forum";
import { loadPickupEntry } from "./adapters/pickup";
import { loadWorkshopEntry } from "./adapters/workshop";
import type { MeAppGroup } from "./types";

const FORUM_BRAND = "#B25B45";
const PICKUP_BRAND = "#f91880";
const WORKSHOP_BRAND = "#7E9A80";

/** 按来源 App 分组，组内入口互不混杂。 */
export function buildMeHubGroups(loginUsername: string): MeAppGroup[] {
  return [
    {
      appId: "forum",
      name: "社区论坛",
      icon: "🏘️",
      brand: FORUM_BRAND,
      entries: [
        {
          id: "forum-posts",
          name: "帖子",
          icon: "📝",
          brand: FORUM_BRAND,
          target: { app: "forum", tab: "posts" },
          load: () => loadForumEntry("posts", loginUsername),
        },
        {
          id: "forum-likes",
          name: "点赞",
          icon: "♥",
          brand: FORUM_BRAND,
          target: { app: "forum", tab: "likes" },
          load: () => loadForumEntry("likes", loginUsername),
        },
        {
          id: "forum-favorites",
          name: "收藏",
          icon: "★",
          brand: FORUM_BRAND,
          target: { app: "forum", tab: "favorites" },
          load: () => loadForumEntry("favorites", loginUsername),
        },
        {
          id: "forum-tumi",
          name: "推米",
          icon: "🌽",
          brand: FORUM_BRAND,
          target: { app: "forum", tab: "pickup" },
          load: () => loadForumEntry("pickup", loginUsername),
        },
      ],
    },
    {
      appId: "pickup",
      name: "米米请就位",
      icon: "🎭",
      brand: PICKUP_BRAND,
      entries: [
        {
          id: "pickup-created",
          name: "我开的楼",
          icon: "🏠",
          brand: PICKUP_BRAND,
          target: { app: "pickup", tab: "created" },
          load: () => loadPickupEntry("created"),
        },
        {
          id: "pickup-joined",
          name: "我参与的楼",
          icon: "💬",
          brand: PICKUP_BRAND,
          target: { app: "pickup", tab: "joined" },
          load: () => loadPickupEntry("joined"),
        },
      ],
    },
    {
      appId: "miniworkshop",
      name: "迷你小作坊",
      icon: "🛠️",
      brand: WORKSHOP_BRAND,
      entries: [
        {
          id: "workshop-favorites",
          name: "我收藏的团",
          icon: "⭐",
          brand: WORKSHOP_BRAND,
          target: { app: "workshop", tab: "favorites" },
          load: () => loadWorkshopEntry("favorites"),
        },
        {
          id: "workshop-joined",
          name: "我参与的团",
          icon: "🤝",
          brand: WORKSHOP_BRAND,
          target: { app: "workshop", tab: "joined" },
          load: () => loadWorkshopEntry("joined"),
        },
      ],
    },
  ];
}
