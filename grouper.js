(function () {
  "use strict";

  const TAB_GROUP_ID_NONE = -1;
  const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);
  // Chrome chrome.tabGroups.Color 열거형에 포함된 유효 색상만 사용합니다.
  const GROUP_COLORS = Object.freeze([
    "blue",
    "cyan",
    "green",
    "yellow",
    "orange",
    "red",
    "pink",
    "purple",
  ]);

  /**
   * http/https URL에서 정규화된 호스트명(도메인)을 추출합니다.
   * 복합 최상위 도메인(.co.kr, .or.kr, .co.uk 등)을 외부 목록 없이 잘못 합치지 않기 위해
   * 맨 앞의 "www."만 제거하고 하위 도메인은 그대로 구분합니다.
   * 내부 페이지(chrome://, chrome-extension://, about:, file: 등)는 null을 반환합니다.
   */
  function extractDomain(rawUrl) {
    if (typeof rawUrl !== "string") {
      return null;
    }
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      return null;
    }

    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch (_err) {
      return null;
    }

    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
      return null;
    }

    let hostname = parsed.hostname.toLowerCase().replace(/\.+$/, "");
    if (!hostname) {
      return null;
    }

    if (hostname.startsWith("www.")) {
      const withoutWww = hostname.slice(4);
      if (withoutWww && !withoutWww.startsWith(".") && withoutWww.includes(".")) {
        hostname = withoutWww;
      }
    }

    return hostname;
  }

  /**
   * 저장 권한(storage) 없이도 같은 도메인에 항상 동일한 색상을 배정하기 위한
   * 단순 FNV-1a 해시 기반 색상 선택 함수입니다.
   */
  function pickColor(domain) {
    const text = typeof domain === "string" ? domain : "";
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    const index = (hash >>> 0) % GROUP_COLORS.length;
    return GROUP_COLORS[index];
  }

  /**
   * 현재 창의 탭 목록을 분석해 "실행 미리보기" 및 "그룹 생성 계획"을 만듭니다.
   * - 탭을 닫거나 삭제하는 작업은 절대 포함하지 않습니다.
   * - 고정 탭(pinned)과 이미 그룹에 속한 탭(groupId !== tabGroupIdNone)은 항상 보존합니다.
   * - 기존 그룹의 groupId를 재사용하지 않으므로 사용자가 만든 그룹은 수정되지 않습니다.
   */
  function planTabGrouping(tabs, options) {
    const opts = options && typeof options === "object" ? options : {};
    const includeSingleTabs = Boolean(opts.includeSingleTabs);
    const collapseGroups =
      opts.collapseGroups === undefined ? true : Boolean(opts.collapseGroups);
    const keepActiveExpanded =
      opts.keepActiveExpanded === undefined
        ? true
        : Boolean(opts.keepActiveExpanded);
    const tabGroupIdNone =
      typeof opts.tabGroupIdNone === "number"
        ? opts.tabGroupIdNone
        : TAB_GROUP_ID_NONE;
    const minTabs = includeSingleTabs ? 1 : 2;

    const safeTabs = Array.isArray(tabs) ? tabs : [];
    const validTabs = safeTabs
      .filter((tab) => tab && typeof tab === "object" && typeof tab.id === "number" && tab.id >= 0)
      .slice()
      .sort((a, b) => {
        const indexA = typeof a.index === "number" ? a.index : Number.MAX_SAFE_INTEGER;
        const indexB = typeof b.index === "number" ? b.index : Number.MAX_SAFE_INTEGER;
        return indexA - indexB;
      });

    const skipped = {
      pinned: 0,
      existingGroup: 0,
      special: 0,
      singleTab: 0,
    };

    const buckets = new Map();

    for (const tab of validTabs) {
      if (tab.pinned === true) {
        skipped.pinned += 1;
        continue;
      }

      if (typeof tab.groupId === "number" && tab.groupId !== tabGroupIdNone) {
        skipped.existingGroup += 1;
        continue;
      }

      const rawUrl =
        typeof tab.url === "string" && tab.url.trim()
          ? tab.url
          : typeof tab.pendingUrl === "string"
            ? tab.pendingUrl
            : "";
      const domain = extractDomain(rawUrl);

      if (!domain) {
        skipped.special += 1;
        continue;
      }

      let bucket = buckets.get(domain);
      if (!bucket) {
        bucket = {
          domain,
          tabIds: [],
          hasActiveTab: false,
        };
        buckets.set(domain, bucket);
      }

      bucket.tabIds.push(tab.id);
      if (tab.active === true) {
        bucket.hasActiveTab = true;
      }
    }

    const groups = [];
    let targetTabCount = 0;

    for (const bucket of buckets.values()) {
      if (bucket.tabIds.length < minTabs) {
        skipped.singleTab += bucket.tabIds.length;
        continue;
      }

      const shouldCollapse = Boolean(
        collapseGroups && !(keepActiveExpanded && bucket.hasActiveTab)
      );

      groups.push({
        domain: bucket.domain,
        title: bucket.domain,
        color: pickColor(bucket.domain),
        tabIds: bucket.tabIds,
        tabCount: bucket.tabIds.length,
        hasActiveTab: bucket.hasActiveTab,
        shouldCollapse,
      });

      targetTabCount += bucket.tabIds.length;
    }

    groups.sort((a, b) => {
      if (b.tabCount !== a.tabCount) {
        return b.tabCount - a.tabCount;
      }
      return a.domain.localeCompare(b.domain);
    });

    return {
      groups,
      summary: {
        totalTabs: validTabs.length,
        targetTabCount,
        groupCount: groups.length,
        skipped,
      },
    };
  }

  const api = {
    TAB_GROUP_ID_NONE,
    GROUP_COLORS,
    extractDomain,
    pickColor,
    planTabGrouping,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (typeof globalThis !== "undefined") {
    globalThis.TabDomainGrouper = api;
  }
})();
