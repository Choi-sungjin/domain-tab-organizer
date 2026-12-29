(function () {
  "use strict";

  const grouper = globalThis.TabDomainGrouper;

  const els = {
    statTotal: document.getElementById("stat-total"),
    statTarget: document.getElementById("stat-target"),
    statPreserved: document.getElementById("stat-preserved"),
    statExcluded: document.getElementById("stat-excluded"),
    optCollapse: document.getElementById("opt-collapse"),
    optKeepActive: document.getElementById("opt-keep-active"),
    rowKeepActive: document.getElementById("row-keep-active"),
    optSingle: document.getElementById("opt-single"),
    previewCount: document.getElementById("preview-count"),
    groupList: document.getElementById("group-list"),
    emptyState: document.getElementById("empty-state"),
    skippedList: document.getElementById("skipped-list"),
    groupBtn: document.getElementById("group-btn"),
    statusBanner: document.getElementById("status-banner"),
  };

  let isRunning = false;
  let currentPlan = null;

  function readOptions() {
    return {
      collapseGroups: els.optCollapse.checked,
      keepActiveExpanded: els.optKeepActive.checked,
      includeSingleTabs: els.optSingle.checked,
      tabGroupIdNone: chrome.tabGroups.TAB_GROUP_ID_NONE,
    };
  }

  function syncOptionStates() {
    const collapseOn = els.optCollapse.checked;
    els.optKeepActive.disabled = !collapseOn || isRunning;
    els.rowKeepActive.classList.toggle("is-disabled", !collapseOn);
    els.optCollapse.disabled = isRunning;
    els.optSingle.disabled = isRunning;
    els.groupBtn.textContent = collapseOn
      ? "도메인별로 묶고 접기"
      : "도메인별로 묶기";
  }

  function showStatus(message, kind) {
    els.statusBanner.textContent = message;
    els.statusBanner.className = "status-banner";
    if (kind === "success") {
      els.statusBanner.classList.add("status-success");
    } else if (kind === "warn") {
      els.statusBanner.classList.add("status-warn");
    } else if (kind === "error") {
      els.statusBanner.classList.add("status-error");
    }
    els.statusBanner.hidden = false;
  }

  function clearStatus() {
    els.statusBanner.hidden = true;
    els.statusBanner.textContent = "";
  }

  async function queryCurrentWindowTabs() {
    const rawTabs = await chrome.tabs.query({ currentWindow: true });
    if (!Array.isArray(rawTabs) || rawTabs.length === 0) {
      return { windowId: undefined, tabs: [] };
    }
    const activeTab = rawTabs.find((tab) => tab.active);
    const windowId =
      activeTab && typeof activeTab.windowId === "number"
        ? activeTab.windowId
        : typeof rawTabs[0].windowId === "number"
          ? rawTabs[0].windowId
          : undefined;
    const tabs =
      typeof windowId === "number"
        ? rawTabs.filter((tab) => tab.windowId === windowId)
        : rawTabs;
    return { windowId, tabs };
  }

  function renderSkippedDetails(skipped) {
    els.skippedList.replaceChildren();

    const items = [
      `고정 탭 보존: ${skipped.pinned}개`,
      `기존 그룹 탭 보존: ${skipped.existingGroup}개`,
      `내부·특수 페이지 제외(chrome://, file:// 등): ${skipped.special}개`,
      `1개만 열린 사이트 제외: ${skipped.singleTab}개`,
    ];

    for (const text of items) {
      const li = document.createElement("li");
      li.textContent = text;
      els.skippedList.appendChild(li);
    }
  }

  function renderPlan(plan) {
    currentPlan = plan;
    const { summary, groups } = plan;
    const preserved = summary.skipped.pinned + summary.skipped.existingGroup;
    const excluded = summary.skipped.special + summary.skipped.singleTab;

    els.statTotal.textContent = String(summary.totalTabs);
    els.statTarget.textContent = String(summary.targetTabCount);
    els.statPreserved.textContent = String(preserved);
    els.statExcluded.textContent = String(excluded);

    els.previewCount.textContent =
      summary.groupCount > 0
        ? `${summary.groupCount}개 그룹 · ${summary.targetTabCount}개 탭`
        : "묶을 대상 없음";

    els.groupList.replaceChildren();

    if (groups.length === 0) {
      els.emptyState.hidden = false;
      if (summary.totalTabs === 0) {
        els.emptyState.textContent = "현재 창에 정리할 열린 탭이 없습니다.";
      } else if (summary.skipped.singleTab > 0 && !els.optSingle.checked) {
        els.emptyState.textContent =
          "2개 이상 열린 사이트가 없습니다. 1개만 열린 사이트도 묶으려면 위 옵션을 켜 주세요.";
      } else {
        els.emptyState.textContent =
          "새로 묶을 미분류 웹 탭이 없습니다. 고정 탭과 기존 그룹은 보존했습니다.";
      }
      els.groupBtn.disabled = true;
    } else {
      els.emptyState.hidden = true;
      for (const group of groups) {
        const li = document.createElement("li");
        li.className = "group-item";

        const main = document.createElement("div");
        main.className = "group-main";

        const dot = document.createElement("span");
        dot.className = `color-dot color-${group.color}`;
        dot.setAttribute("aria-hidden", "true");

        const domainEl = document.createElement("span");
        domainEl.className = "group-domain";
        domainEl.textContent = group.domain;
        domainEl.title = group.domain;

        main.appendChild(dot);
        main.appendChild(domainEl);

        const meta = document.createElement("div");
        meta.className = "group-meta";

        const countEl = document.createElement("span");
        countEl.className = "tab-count";
        countEl.textContent = `${group.tabCount}개`;

        const badge = document.createElement("span");
        badge.className = "badge";
        if (group.shouldCollapse) {
          badge.classList.add("badge-collapse");
          badge.textContent = "접기";
        } else if (els.optCollapse.checked && group.hasActiveTab) {
          badge.textContent = "현재 탭 · 펼침";
        } else {
          badge.textContent = "펼침";
        }

        meta.appendChild(countEl);
        meta.appendChild(badge);

        li.appendChild(main);
        li.appendChild(meta);
        els.groupList.appendChild(li);
      }
      els.groupBtn.disabled = isRunning;
    }

    renderSkippedDetails(summary.skipped);
  }

  async function refreshPreview() {
    syncOptionStates();
    try {
      const { tabs } = await queryCurrentWindowTabs();
      const plan = grouper.planTabGrouping(tabs, readOptions());
      renderPlan(plan);
    } catch (_err) {
      els.previewCount.textContent = "오류";
      els.groupBtn.disabled = true;
      showStatus("현재 창의 탭 정보를 불러오지 못했습니다. 다시 열어 시도해 주세요.", "error");
    }
  }

  async function handleGroupClick() {
    if (isRunning) {
      return;
    }
    if (!currentPlan || currentPlan.groups.length === 0) {
      return;
    }

    isRunning = true;
    syncOptionStates();
    els.groupBtn.disabled = true;
    clearStatus();

    let createdGroupCount = 0;
    let groupedTabCount = 0;
    let collapsedGroupCount = 0;
    let failedGroupCount = 0;
    let styleErrorCount = 0;
    let collapseErrorCount = 0;
    let skipped = { pinned: 0, existingGroup: 0, special: 0, singleTab: 0 };

    try {
      // 버튼을 누른 시점의 최신 탭 상태로 다시 계산해 방금 고정·그룹화된 탭을 보호합니다.
      const { windowId, tabs } = await queryCurrentWindowTabs();
      const freshPlan = grouper.planTabGrouping(tabs, readOptions());
      skipped = freshPlan.summary.skipped;

      if (freshPlan.groups.length === 0) {
        renderPlan(freshPlan);
        showStatus("정리할 미분류 탭이 없습니다. 기존 상태는 그대로 유지했습니다.", "warn");
        return;
      }

      for (const group of freshPlan.groups) {
        let groupId = null;
        try {
          const groupOptions = { tabIds: group.tabIds };
          if (typeof windowId === "number") {
            groupOptions.createProperties = { windowId };
          }
          groupId = await chrome.tabs.group(groupOptions);
          createdGroupCount += 1;
          groupedTabCount += group.tabIds.length;
        } catch (_err) {
          failedGroupCount += 1;
          continue;
        }

        try {
          await chrome.tabGroups.update(groupId, {
            title: group.title,
            color: group.color,
          });
        } catch (_err) {
          styleErrorCount += 1;
        }

        if (group.shouldCollapse) {
          try {
            await chrome.tabGroups.update(groupId, { collapsed: true });
            collapsedGroupCount += 1;
          } catch (_err) {
            collapseErrorCount += 1;
          }
        }
      }

      const parts = [
        `${createdGroupCount}개 그룹(${groupedTabCount}개 탭) 정리 완료`,
      ];
      if (collapsedGroupCount > 0) {
        parts.push(`${collapsedGroupCount}개 접힘`);
      }
      if (skipped.pinned > 0 || skipped.existingGroup > 0) {
        parts.push(
          `고정 ${skipped.pinned}개·기존 그룹 ${skipped.existingGroup}개 보존`
        );
      }

      const warnings = [];
      if (failedGroupCount > 0) {
        warnings.push(`생성 실패 ${failedGroupCount}개`);
      }
      if (styleErrorCount > 0) {
        warnings.push(`이름/색상 적용 실패 ${styleErrorCount}개`);
      }
      if (collapseErrorCount > 0) {
        warnings.push(`접기 실패 ${collapseErrorCount}개`);
      }

      const message =
        warnings.length > 0
          ? `${parts.join(", ")}. 일부 확인 필요: ${warnings.join(", ")}.`
          : `${parts.join(", ")}.`;
      showStatus(message, warnings.length > 0 ? "warn" : "success");
    } catch (_err) {
      showStatus("탭 정리 중 오류가 발생했습니다. 탭은 닫히거나 삭제되지 않았습니다.", "error");
    } finally {
      isRunning = false;
      syncOptionStates();
      await refreshPreview();
    }
  }

  els.optCollapse.addEventListener("change", () => {
    refreshPreview();
  });
  els.optKeepActive.addEventListener("change", () => {
    refreshPreview();
  });
  els.optSingle.addEventListener("change", () => {
    refreshPreview();
  });
  els.groupBtn.addEventListener("click", () => {
    handleGroupClick();
  });

  const versionEl = document.getElementById("app-version");
  if (versionEl && chrome.runtime && typeof chrome.runtime.getManifest === "function") {
    versionEl.textContent = chrome.runtime.getManifest().version;
  }

  refreshPreview();
})();
