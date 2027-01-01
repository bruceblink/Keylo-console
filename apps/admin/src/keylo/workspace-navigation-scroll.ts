/** 只滚动导航区域，避免切换页签时改变页面的纵向位置。 */
export function revealNavigationItem(container: HTMLElement, item: HTMLElement) {
  const bounds = container.getBoundingClientRect()
  const target = item.getBoundingClientRect()
  const inset = 3
  if (target.left < bounds.left + inset || target.width > bounds.width - inset * 2) {
    container.scrollLeft += target.left - bounds.left - inset
  } else if (target.right > bounds.right - inset) {
    container.scrollLeft += target.right - bounds.right + inset
  }
}

/** 容器宽度变化后重新显示当前项。用户主动滚动时不改变位置。 */
export function observeNavigationItem(container: HTMLElement, item: HTMLElement) {
  const reveal = () => {
    const focused = document.activeElement
    const target =
      focused instanceof HTMLElement && container.contains(focused)
        ? (focused.closest('li') ?? focused)
        : item
    revealNavigationItem(container, target)
  }
  const observer = new ResizeObserver(reveal)
  observer.observe(container)
  reveal()
  return () => observer.disconnect()
}
