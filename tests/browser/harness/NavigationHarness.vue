<script setup lang="ts" vapor>
import { computed } from 'vue'
import {
  SoraAccordion,
  SoraBreadcrumbs,
  SoraPagination,
  SoraProvider,
  SoraTabs,
  iconUser,
  type SoraAccordionItem,
  type SoraBreadcrumbItem,
  type SoraTabItem,
} from '@your-scope/ui'

export interface NavigationState {
  tab: string
  /** Something the `tab` slot adds to the first tab. */
  tabNote: string
  /** Label of the first tab. */
  firstTab: string
  /** The other tabs in the opposite order. */
  tabsReversed: boolean
  activation: 'automatic' | 'manual'
  orientation: 'horizontal' | 'vertical'
  open: string[]
  /** Puts a field into the title of every question. */
  titleField: boolean
  multiple: boolean
  collapsible: boolean
  page: number
  pageCount: number
  paginationWidth: string
  paginationDisabled: boolean
  locale: string
}

const { state } = defineProps<{ state: NavigationState }>()

// Narrowed item types: the models of these components are `item.value`.
interface Section extends SoraTabItem {
  value: string
}
interface Question extends SoraAccordionItem {
  value: string
}

const others: Section[] = [
  { value: 'billing', label: 'Billing' },
  { value: 'team', label: 'Team', disabled: true },
  { value: 'security', label: 'Security' },
]
const tabs = computed<Section[]>(() => [
  { value: 'profile', label: state.firstTab, icon: iconUser },
  ...(state.tabsReversed ? others.toReversed() : others),
])

const questions: Question[] = [
  { value: 'q1', label: 'What is included?', content: 'Everything in the catalogue.' },
  { value: 'q2', label: 'Can I theme it?' },
  { value: 'q3', label: 'Is it archived?', content: 'Not available.', disabled: true },
  { value: 'q4', label: 'Where are the docs?', content: 'In the docs folder.' },
]

const trail: SoraBreadcrumbItem[] = [
  { label: 'Home', href: '#home' },
  { label: 'Projects', href: '#projects' },
  { label: 'Archive' },
  { label: 'Roadmap', href: '#roadmap' },
]
</script>

<template>
  <button type="button" data-testid="before">before</button>

  <SoraTabs
    v-model="state.tab"
    data-testid="tabs"
    label="Account sections"
    :items="tabs"
    :activation="state.activation"
    :orientation="state.orientation"
  >
    <template v-if="state.tabNote" #tab="{ item }">
      {{ item.label }}<small v-if="item.value === 'profile'" aria-hidden="true">{{ state.tabNote }}</small>
    </template>
    <template #content="{ item }">
      <p data-testid="tab-content">{{ item.label }} content</p>
    </template>
  </SoraTabs>

  <SoraAccordion
    v-model="state.open"
    data-testid="accordion"
    :items="questions"
    :multiple="state.multiple"
    :collapsible="state.collapsible"
  >
    <template v-if="state.titleField" #title="{ item }">
      {{ item.label }} <input :data-testid="`title-${item.value}`" aria-label="Rename" value="Name" />
    </template>
    <template #content="{ item, open }">
      <span v-if="item.value === 'q2'" :data-testid="`panel-${item.value}`" :data-open="open">
        <a href="#theme" data-testid="panel-link">Read the theming guide</a>
        <input data-testid="panel-field" aria-label="Question" value="How?" />
      </span>
      <span v-else :data-testid="`panel-${item.value}`">{{ item.content }}</span>
    </template>
  </SoraAccordion>

  <SoraBreadcrumbs data-testid="breadcrumbs" :items="trail" />
  <SoraBreadcrumbs data-testid="breadcrumbs-custom" label="Folder path" :items="trail">
    <template #item="{ item, current }">
      <span :data-current="current">[{{ item.label }}]</span>
    </template>
  </SoraBreadcrumbs>

  <SoraProvider :locale="state.locale">
    <div data-testid="pagination-box" :style="{ inlineSize: state.paginationWidth }">
      <SoraPagination
        v-model:page="state.page"
        data-testid="pagination"
        :page-count="state.pageCount"
        :disabled="state.paginationDisabled"
      />
    </div>
    <SoraPagination
      v-model:page="state.page"
      data-testid="pagination-total"
      label="Results pages"
      :total="95"
      :page-size="10"
    />
  </SoraProvider>
</template>
