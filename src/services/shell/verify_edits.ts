import { executeDocEdit } from './doc-edit.ts';
import { executeCodeEdit } from './code-edit.ts';

async function verify() {
    console.log('--- Verifying docEdit ---');
    const docPath = 'e:\\Code\\Code\\omniclaw\\v1\\test_doc.md';

    // 1. Create test doc
    const electronAPI = (window as any).electronAPI;
    await electronAPI.fsWriteFile(docPath, '# Introduction\nHello world\n\n# Details\nSome details here.');

    // 2. Test replaceSection
    const res1 = await executeDocEdit('replaceSection', {
        path: docPath,
        heading: 'Introduction',
        replacement: 'Replaced introduction content.'
    });
    console.log('replaceSection result:', res1.success);

    const content1 = await electronAPI.fsReadFile(docPath);
    console.log('Content after replaceSection:\n', content1.content);

    console.log('\n--- Verifying codeEdit ---');
    const codePath = 'e:\\Code\\Code\\omniclaw\\v1\\test_code.ts';

    // 1. Create test code
    await electronAPI.fsWriteFile(codePath, 'function add(a, b) {\n    return a + b;\n}\n\nfunction sub(a, b) {\n    return a - b;\n}');

    // 2. Test applyDiff
    const diff = `--- test_code.ts
+++ test_code.ts
@@ -1,3 +1,3 @@
 function add(a, b) {
-    return a + b;
+    return a + b + 0;
 }`;

    const res2 = await executeCodeEdit('applyDiff', {
        path: codePath,
        diff: diff
    });
    console.log('applyDiff result:', res2.success);

    const content2 = await electronAPI.fsReadFile(codePath);
    console.log('Content after applyDiff:\n', content2.content);
}

verify().catch(console.error);
