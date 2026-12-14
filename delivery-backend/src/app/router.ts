import { createRouter, createWebHistory, type RouteLocation } from 'vue-router'
import {
  legacyExecutionPaths,
  legacyRedirectPaths,
  pluginManagementRedirect,
  workspaceLocation,
  workspaceViews
} from '../pages/agent/workspace-navigation'

const redirectWorkspace = (to: RouteLocation) => ({
  ...workspaceLocation(to.path, to.query)!,
  hash: to.hash
})

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    { path: '/', redirect: '/agent' },
    { path: '/agent', component: () => import('../pages/agent/index.vue') },
    ...workspaceViews
      .filter((view) => !view.path.includes('?'))
      .map((view) => ({ path: view.path, redirect: redirectWorkspace })),
    ...Object.keys(legacyExecutionPaths).map((path) => ({ path, redirect: redirectWorkspace })),
    ...Object.keys(legacyRedirectPaths).map((path) => ({ path, redirect: redirectWorkspace })),
    { path: '/:pathMatch(.*)*', redirect: '/agent?view=today' }
  ]
})

router.beforeEach((to) => {
  const target = pluginManagementRedirect(to.path, to.query)
  if (target) return { ...target, hash: to.hash, replace: true }
})
