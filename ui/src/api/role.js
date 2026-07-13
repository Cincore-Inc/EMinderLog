import request from '@/utils/request'

export function getRoutes() {
  return request({
    url: '/eminderlog/routes',
    method: 'get'
  })
}

export function getRoles() {
  return request({
    url: '/eminderlog/roles',
    method: 'get'
  })
}

export function addRole(data) {
  return request({
    url: '/eminderlog/role',
    method: 'post',
    data
  })
}

export function updateRole(id, data) {
  return request({
    url: `/eminderlog/role/${id}`,
    method: 'put',
    data
  })
}

export function deleteRole(id) {
  return request({
    url: `/eminderlog/role/${id}`,
    method: 'delete'
  })
}
