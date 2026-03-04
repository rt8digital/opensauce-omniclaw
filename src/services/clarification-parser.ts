/**
 * Clarification & Next Steps Parser
 * Detects when AI is asking questions or providing next steps
 */

export interface ClarificationData {
    isAskingQuestions: boolean;
    questions: string[];
    understoodContext: string;
    options: { label: string; description: string }[];
}

export interface NextStepsData {
    hasNextSteps: boolean;
    steps: { action: string; description: string }[];
    isComplete: boolean;
    followUpQuestion?: string;
}

/**
 * Parse AI response for clarification requests
 */
export function parseClarification(response: string): ClarificationData {
    const result: ClarificationData = {
        isAskingQuestions: false,
        questions: [],
        understoodContext: '',
        options: []
    };

    // Check for clarification header
    if (response.includes('🤔 I Need More Information') ||
        response.includes('**🤔 I Need More Information**')) {
        result.isAskingQuestions = true;
    }

    // Extract numbered questions (format: "1. **Question** - Why this matters")
    const questionRegex = /\d+\.\s*\*?\*?([^\*\n]+)\*?\*?\s*[-–]\s*([^\n]+)/g;
    let match;
    while ((match = questionRegex.exec(response)) !== null) {
        result.questions.push(`${match[1].trim()} - ${match[2].trim()}`);
    }

    // Extract "What I understand so far" section
    const understandMatch = response.match(/\*\*What I understand so far:\*\*\s*([\s\S]*?)(?=\*\*Possible approaches|\*\*Next Steps|$)/i);
    if (understandMatch) {
        result.understoodContext = understandMatch[1].trim();
    }

    // Extract options (format: "- **Option A:** description")
    const optionRegex = /[-*]\s*\*?\*?(Option\s+[A-Z]:?)\*?\*?\s*[-:]?\s*([^\n]+)/gi;
    while ((match = optionRegex.exec(response)) !== null) {
        result.options.push({
            label: match[1].trim(),
            description: match[2].trim()
        });
    }

    return result;
}

/**
 * Parse AI response for next steps
 */
export function parseNextSteps(response: string): NextStepsData {
    const result: NextStepsData = {
        hasNextSteps: false,
        steps: [],
        isComplete: false
    };

    // Check for next steps header
    if (response.includes('🎯 Next Steps') ||
        response.includes('**🎯 Next Steps**') ||
        response.includes('## Next Steps')) {
        result.hasNextSteps = true;
    }

    // Check for completion indicators
    if (response.includes('✅ Task complete') ||
        response.includes('Task complete') ||
        response.includes('no further action needed')) {
        result.isComplete = true;
    }

    // Extract numbered steps (format: "1. **Action** - description")
    const stepRegex = /\d+\.\s*\*?\*?([^\*\n-]+)\*?\*?\s*[-–]\s*([^\n]+)/g;
    let match;
    while ((match = stepRegex.exec(response)) !== null) {
        result.steps.push({
            action: match[1].trim(),
            description: match[2].trim()
        });
    }

    // Extract follow-up question (format: "❓ Let me know if...")
    const followUpMatch = response.match(/[❓?]\s*Let me know if you'd like me to\s+(.+)$/mi);
    if (followUpMatch) {
        result.followUpQuestion = followUpMatch[1].trim();
    }

    return result;
}

/**
 * Check if response needs user input/clarification
 */
export function needsUserInput(response: string): boolean {
    const clarification = parseClarification(response);
    return clarification.isAskingQuestions && clarification.questions.length > 0;
}

/**
 * Extract actionable items from AI response
 */
export function extractActionableItems(response: string): {
    type: 'question' | 'step' | 'option';
    text: string;
    description?: string;
}[] {
    const items: { type: 'question' | 'step' | 'option'; text: string; description?: string }[] = [];

    const clarification = parseClarification(response);
    const nextSteps = parseNextSteps(response);

    // Add questions
    clarification.questions.forEach(q => {
        items.push({ type: 'question', text: q });
    });

    // Add options
    clarification.options.forEach(o => {
        items.push({ type: 'option', text: o.label, description: o.description });
    });

    // Add next steps
    nextSteps.steps.forEach(s => {
        items.push({ type: 'step', text: s.action, description: s.description });
    });

    return items;
}

/**
 * Format a quick reply suggestion based on AI response
 */
export function generateQuickReplies(response: string): string[] {
    const replies: string[] = [];
    const clarification = parseClarification(response);
    const nextSteps = parseNextSteps(response);

    // If AI is asking questions, provide options as quick replies
    if (clarification.options.length > 0) {
        clarification.options.forEach(opt => {
            replies.push(`Go with ${opt.label}`);
        });
    }

    // If there are next steps, provide them as quick replies
    if (nextSteps.steps.length > 0) {
        nextSteps.steps.forEach(step => {
            replies.push(step.action);
        });
    }

    // Add common follow-ups
    if (needsUserInput(response)) {
        replies.push('Let me provide more details...');
    }

    if (!nextSteps.isComplete && nextSteps.hasNextSteps) {
        replies.push('Yes, proceed with the first step');
    }

    return replies.slice(0, 5); // Limit to 5 suggestions
}
