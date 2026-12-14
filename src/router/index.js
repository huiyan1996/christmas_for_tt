import { createRouter, createWebHistory } from 'vue-router';

const routes = [
  { path: '/', name: 'tree', component: () => import('../views/TreeView.vue') },
  { path: '/submit', name: 'submit', component: () => import('../views/SubmitView.vue') },
  // hidden wish manager — not linked from the menu, password protected
  { path: '/admin', name: 'admin', component: () => import('../views/AdminView.vue') },
  { path: '/:pathMatch(.*)*', redirect: '/' },
];

export default createRouter({
  history: createWebHistory(),
  routes,
});
