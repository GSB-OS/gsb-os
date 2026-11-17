import { test } from 'node:test';
import assert from 'node:assert/strict';

import { isSeller, isAdmin, canDelete } from '../../lib/marketplace/permissions.js';

const listing = { sellerId: 7 };
const seller = { id: 7, role: 'student' };
const other = { id: 8, role: 'student' };
const leader = { id: 9, role: 'group_leader' };
const admin = { id: 10, role: 'admin' };

test('only the seller is the seller', () => {
  assert.equal(isSeller(seller, listing), true);
  for (const u of [other, leader, admin, null]) assert.equal(isSeller(u, listing), false);
});

test('only admins are admins', () => {
  assert.equal(isAdmin(admin), true);
  for (const u of [seller, other, leader, null]) assert.equal(isAdmin(u), false);
});

test('the seller or an admin can delete; group leaders and other students cannot', () => {
  assert.equal(canDelete(seller, listing), true);
  assert.equal(canDelete(admin, listing), true);
  for (const u of [other, leader, null]) assert.equal(canDelete(u, listing), false);
});
