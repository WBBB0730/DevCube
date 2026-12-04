# 数据源表格基于 TanStack Table 9 与虚拟滚动自绘外壳

**Data Source Tab** 的数据表格需要撑住海量行与上百列、支持拖选多块格子复制为 TSV，并为日后单元格内联编辑留出空间。市面上 `react-data-grid` 缺区域选择且长期停留在 beta，AG Grid 的区域选择与剪贴板收费，Glide Data Grid 滞后于 React 19；因此选用支持区域选择的 TanStack Table 9 管状态、复用项目已有的 TanStack Virtual 做行列虚拟化，界面与键盘操作由我们按项目视觉规范自绘，代价是表壳交互与滚动定位由项目自行维护。
