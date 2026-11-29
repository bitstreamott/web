/**
 * Tree-shaken ECharts. Register only what we use; add a chart type here before using it.
 * Imported only by the chart wrappers, so pages without charts never load ECharts.
 * The map parts register in WorldMap.vue, so line-chart-only pages skip them.
 */
import { BarChart, LineChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'

use([CanvasRenderer, LineChart, BarChart, GridComponent, TooltipComponent, LegendComponent])
