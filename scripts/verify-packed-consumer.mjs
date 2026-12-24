import assert from 'node:assert/strict';
import { accessSync } from 'node:fs';
import { stepNumber } from '@palmui/forms/number';
import { createNumberController, mountTextInput, mountOtpField, mountEmailInput, mountTagInput, mountNumberField } from '@palmui/forms';
import { mountSearchInput } from '@palmui/forms/search';

const peer = process.argv[2];
assert.ok(peer === 'absent' || peer === 'present', 'Specify actual Select peer presence');
if (peer === 'absent') {
  assert.throws(() => import.meta.resolve('@palmui/select'), { code: 'ERR_MODULE_NOT_FOUND' });
} else {
  assert.equal(typeof (await import('@palmui/select')).selectPopupGeometry, 'function');
  accessSync(new URL(import.meta.resolve('@palmui/select/styles.css')));
}
accessSync(new URL(import.meta.resolve('@palmui/forms/styles.css')));
assert.equal(stepNumber(.1,.2,1),.3);
assert.equal(createNumberController().getSnapshot().value,null);
for (const binding of [mountTextInput,mountOtpField,mountEmailInput,mountTagInput,mountNumberField,mountSearchInput]) assert.equal(typeof binding,'function');
