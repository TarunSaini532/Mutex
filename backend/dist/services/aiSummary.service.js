"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateDriveSummaries = void 0;
const groq_sdk_1 = __importDefault(require("groq-sdk"));
const prisma_1 = require("../prisma");
const groq = new groq_sdk_1.default({
    apiKey: process.env.GROQ_API_KEY || ''
});
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const generateDriveSummaries = async (driveId) => {
    // Fire and forget logic, we don't await this entirely in the HTTP handler
    console.log(`Starting background generation of AI summaries for drive: ${driveId}`);
    try {
        // 1. Fetch all students who have at least one review for this drive
        const studentsWithReviews = await prisma_1.prisma.student.findMany({
            where: {
                reviews: {
                    some: { driveId }
                }
            },
            include: {
                reviews: {
                    where: { driveId }
                }
            }
        });
        console.log(`Found ${studentsWithReviews.length} students with reviews to process for drive ${driveId}`);
        // 2. Process sequentially with a delay to respect rate limits
        for (const student of studentsWithReviews) {
            try {
                if (!process.env.GROQ_API_KEY) {
                    console.warn('GROQ_API_KEY is not set. Skipping AI summary generation.');
                    break;
                }
                const tags = student.reviews.flatMap(r => r.tags).join(', ');
                const notes = student.reviews.map(r => r.notes).filter(Boolean).join('\n---\n');
                const prompt = `You are an expert HR and technical recruiter. Review the following feedback points for a candidate from their interview rounds:
Tags: ${tags}
Notes:
${notes}

Synthesize this into a concise, professional "areas to work on" summary for the candidate. Focus strictly on constructive feedback based only on the provided notes and tags. Do not exceed 3 sentences.`;
                const chatCompletion = await groq.chat.completions.create({
                    messages: [
                        { role: 'system', content: 'You are a helpful assistant summarizing interview feedback.' },
                        { role: 'user', content: prompt }
                    ],
                    model: 'llama-3.1-8b-instant',
                    temperature: 0.5,
                    max_tokens: 150
                });
                const summaryContent = chatCompletion.choices[0]?.message?.content?.trim() || 'No feedback generated.';
                await prisma_1.prisma.driveSummary.upsert({
                    where: {
                        studentId_driveId: {
                            studentId: student.id,
                            driveId: driveId
                        }
                    },
                    update: { content: summaryContent },
                    create: {
                        studentId: student.id,
                        driveId: driveId,
                        content: summaryContent
                    }
                });
                console.log(`Successfully generated summary for student ${student.id}`);
            }
            catch (err) {
                console.error(`Failed to generate summary for student ${student.id}:`, err);
            }
            // Delay to avoid hitting Groq rate limits
            await delay(2000);
        }
        console.log(`Finished background generation for drive: ${driveId}`);
    }
    catch (error) {
        console.error(`Fatal error in generateDriveSummaries for drive ${driveId}:`, error);
    }
};
exports.generateDriveSummaries = generateDriveSummaries;
