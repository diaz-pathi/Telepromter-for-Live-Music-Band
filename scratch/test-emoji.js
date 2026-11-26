function cleanToastMessage(str) {
    if (!str || typeof str !== 'string') return '';
    return str.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F900}-\u{1F9FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}]/gu, '')
              .replace(/\s{2,}/g, ' ')
              .trim();
}

console.log('Result 1:', cleanToastMessage('✅ Saved 8 lines in this section to database!'));
console.log('Result 2:', cleanToastMessage('Track "Test Song" added successfully! 🎉'));
console.log('Result 3:', cleanToastMessage('✓ Clean check'));
