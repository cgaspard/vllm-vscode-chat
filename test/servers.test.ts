import assert from 'node:assert/strict';
import { test } from 'node:test';
import { retargetSettingUrl } from '../src/core/servers';

test('retargetSettingUrl moves only the servers still on the old setting URL', () => {
  const servers = [
    { id: 'a', url: 'http://10.0.0.5:8000/v1' },
    { id: 'b', url: 'http://gpu-box:8000/v1' },
  ];
  assert.deepEqual(retargetSettingUrl(servers, 'http://10.0.0.5:8000/v1', 'http://10.0.0.9:8000/v1'), [
    { id: 'a', url: 'http://10.0.0.9:8000/v1' },
    { id: 'b', url: 'http://gpu-box:8000/v1' },
  ]);
});

test('retargetSettingUrl leaves the list alone when nothing matches', () => {
  const servers = [{ id: 'a', url: 'http://gpu-box:8000/v1' }];
  assert.equal(retargetSettingUrl(servers, 'http://10.0.0.5:8000/v1', 'http://10.0.0.9:8000/v1'), servers);
  assert.equal(retargetSettingUrl(servers, '', 'http://10.0.0.9:8000/v1'), servers);
  assert.equal(retargetSettingUrl(servers, 'http://gpu-box:8000/v1', 'http://gpu-box:8000/v1'), servers);
});
