/** 接口时间使用 UTC，图表和数据表保留相同的时间边界。 */
export function utcLabel(value: string) {
  return value.slice(0, 16).replace('T', ' ')
}
