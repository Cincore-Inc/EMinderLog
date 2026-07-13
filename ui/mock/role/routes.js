// Mock route data mirrors the real application routes.

const constantRoutes = [
  {
    path: '/redirect',
    component: 'layout/Layout',
    hidden: true,
    children: [
      {
        path: '/redirect/:path(.*)',
        component: 'views/redirect/index'
      }
    ]
  },
  {
    path: '/login',
    component: 'views/login/index',
    hidden: true
  },
  {
    path: '/auth-redirect',
    component: 'views/login/auth-redirect',
    hidden: true
  },
  {
    path: '/404',
    component: 'views/error-page/404',
    hidden: true
  },
  {
    path: '/401',
    component: 'views/error-page/401',
    hidden: true
  },
  {
    path: '/',
    component: 'layout/Layout',
    redirect: '/index',
    children: [
      {
        path: 'index',
        component: 'views/home/index',
        name: 'Documentation',
        meta: { title: '数据概览', icon: 'homepage', affix: true }
      }
    ]
  },
  {
    path: '/trendAnalysis',
    component: 'layout/Layout',
    redirect: '/trend',
    children: [
      {
        path: 'trend',
        component: 'views/visitor-analysis/trend-analysis',
        name: 'trend',
        meta: { title: '趋势分析', icon: 'trend', affix: true }
      }
    ]
  }
]

const asyncRoutes = [
  {
    path: '/visitorAnalysis',
    component: 'layout/Layout',
    redirect: 'noRedirect',
    name: 'visitorAnalysis',
    meta: { title: '访客分析', icon: 'visitor' },
    children: [
      {
        path: 'newoldVisitor',
        component: 'views/visitor-analysis/newOld-visitor-analysis',
        name: 'newoldVisitor',
        meta: { title: '新老访客' }
      },
      {
        path: 'regional',
        component: 'views/visitor-analysis/regional-analysis',
        name: 'regional',
        meta: { title: '地域分析' }
      },
      {
        path: 'sourceWeb',
        component: 'views/visitor-analysis/sourceWeb-analysis',
        name: 'sourceWebAnalysis',
        meta: { title: '来源网站' }
      },
      {
        path: 'channel',
        component: 'views/visitor-analysis/channel-analysis',
        name: 'channel',
        meta: { title: '渠道分析' }
      },
      {
        path: 'equipment',
        component: 'views/visitor-analysis/equipment-analysis',
        name: 'equipment',
        meta: { title: '设备分析' }
      }
    ]
  },
  {
    path: '/access',
    component: 'layout/Layout',
    redirect: '/access/visitedPage',
    name: 'access',
    alwaysShow: true,
    meta: { title: '访问分析', icon: 'access' },
    children: [
      {
        path: 'visitedPage',
        component: 'views/visitor-analysis/visited-page',
        name: 'visitedPage',
        meta: { title: '受访页面' }
      },
      {
        path: 'search',
        component: 'views/visitor-analysis/search-analysis',
        name: 'search',
        meta: { title: '站外搜索' }
      }
    ]
  },
  {
    path: '/userBehavior',
    component: 'layout/Layout',
    redirect: '/userBehavior/portrait',
    name: 'userBehavior',
    alwaysShow: true,
    meta: { title: '用户分析', icon: 'userBehavior' },
    children: [
      {
        path: 'portrait',
        component: 'views/user-behavior/index',
        name: 'portrait',
        meta: { title: '用户画像' }
      },
      {
        path: 'userLoyalty',
        component: 'views/visitor-analysis/user-loyalty-analysis',
        name: 'userLoyalty',
        meta: { title: '忠诚度分析' }
      }
    ]
  },
  {
    path: '/crashAnalysis',
    component: 'layout/Layout',
    redirect: '/crashAnalysis/crash',
    children: [
      {
        path: 'crash',
        component: 'views/collapse-analysis/index',
        name: 'crash',
        meta: { title: 'App崩溃分析', icon: 'trend', affix: true }
      }
    ]
  },
  {
    path: '/sysManage',
    component: 'layout/Layout',
    redirect: '/sysManage/appManage',
    name: 'sysManage',
    alwaysShow: true,
    meta: { title: '系统设置', icon: 'setting' },
    children: [
      {
        path: 'appManage',
        component: 'views/sys-manage/app-manage',
        name: 'appManage',
        meta: { title: '项目管理', icon: '' }
      },
      {
        path: 'globalSetting',
        component: 'views/sys-manage/global-setting',
        name: 'globalSetting',
        meta: { title: '全局设置', icon: '' }
      },
      {
        path: 'user',
        component: 'views/auth-manage/User',
        name: 'user',
        meta: { title: '账号管理', icon: '' }
      }
    ]
  },
  {
    path: '/apiKey',
    component: 'layout/Layout',
    redirect: '/manage',
    children: [
      {
        path: 'manage',
        component: 'views/sys-manage/api-key',
        name: 'manage',
        meta: { title: '密钥管理', icon: 'setting', affix: true }
      }
    ]
  },
  { path: '*', redirect: '/index', hidden: true }
]

module.exports = {
  constantRoutes,
  asyncRoutes
}
