
const options = {
    tools: [
        {
            type: 'function',
            function: {
                name: 'testTool',
                description: 'A test tool'
            }
        }
    ]
};

function test() {
    let fullContextPrompt = '';
    for (const tool of options.tools) {
        // Handle both flat tool format and OpenAI-style wrapped format
        const t = (tool).function || tool;
        const toolName = t.name || 'unknown';
        const toolDesc = t.description || '';

        fullContextPrompt += `- **${toolName}**: ${toolDesc}\n`;
    }
    console.log(fullContextPrompt);
}

test();
