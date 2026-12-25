import { createRouter, createWebHistory } from 'vue-router';

const routes = [
  { path: '/', name: 'tree', component: () => import('../views/TreeView.vue') },
  { path: '/:pathMatch(.*)*', redirect: '/' },
];

export default createRouter({
  history: createWebHistory(),
  routes,
});
