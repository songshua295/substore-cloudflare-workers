import { computed } from "vue";
import type { Ref } from "vue";

const mergeVisibleOrder = <T>(
  source: T[],
  reorderedVisibleItems: T[],
  shouldInclude: (item: T) => boolean,
) => {
  let visibleIndex = 0;

  return source.map((item) => {
    if (!shouldInclude(item)) {
      return item;
    }

    const reorderedItem = reorderedVisibleItems[visibleIndex];
    visibleIndex += 1;
    return reorderedItem ?? item;
  });
};

// 稳定分区：把 shouldToEnd 返回 true 的条目移到末尾，其余保持相对顺序
const partitionToEnd = <T>(
  visibleItems: T[],
  shouldToEnd: (item: T) => boolean,
) => {
  const normalItems: T[] = [];
  const endItems: T[] = [];
  visibleItems.forEach((item) => {
    if (shouldToEnd(item)) {
      endItems.push(item);
    } else {
      normalItems.push(item);
    }
  });
  return [...normalItems, ...endItems];
};

export const useFilteredDraggableList = <T>(
  source: Ref<T[]>,
  shouldInclude: (item: T) => boolean,
  shouldToEnd?: (item: T) => boolean,
) => {
  return computed<T[]>({
    // 过滤后若提供了 shouldToEnd，则在同级内把命中项稳定排到末尾
    get: () => {
      const visibleItems = source.value.filter(shouldInclude);
      if (!shouldToEnd) {
        return visibleItems;
      }
      return partitionToEnd(visibleItems, shouldToEnd);
    },
    set: (reorderedVisibleItems) => {
      source.value = mergeVisibleOrder(
        source.value,
        reorderedVisibleItems,
        shouldInclude,
      );
    },
  });
};
