import Groq from 'groq-sdk';
import { prisma } from '../prisma';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY || ''
});

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const generateDriveSummaries = async (driveId: string) => {
  // Fire and forget logic, we don't await this entirely in the HTTP handler
  console.log(`Starting background generation of AI summaries for drive: ${driveId}`);

  try {
    // 1. Fetch all students who have at least one review for this drive
    const studentsWithReviews = await prisma.student.findMany({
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

        const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

        const chatCompletion = await groq.chat.completions.create({
          messages: [
            { role: 'system', content: 'You are a helpful assistant summarizing interview feedback.' },
            { role: 'user', content: prompt }
          ],
          model,
          temperature: 0.5,
          max_tokens: 250
        });

        const summaryContent = chatCompletion.choices[0]?.message?.content?.trim() || 'No feedback generated.';

        await prisma.driveSummary.upsert({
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
      } catch (err) {
        console.error(`Failed to generate summary for student ${student.id}:`, err);
      }
      
      // Delay to avoid hitting Groq rate limits
      await delay(2000); 
    }
    console.log(`Finished background generation for drive: ${driveId}`);
  } catch (error) {
    console.error(`Fatal error in generateDriveSummaries for drive ${driveId}:`, error);
  }
};
