import { Minus, Plus } from "lucide-react";

/** Perguntas que abrem no toque. É `<details>` nativo: funciona sem JavaScript e é indexável. */
export function QuestionList({
  questions,
}: {
  questions: readonly { question: string; answer: string }[];
}) {
  return (
    <div className="divide-y divide-divider border-b border-divider">
      {questions.map(({ question, answer }) => (
        <details key={question} className="group">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-sm py-3 font-semibold outline-none marker:content-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            {question}
            <Plus aria-hidden="true" className="size-5 shrink-0 group-open:hidden" />
            <Minus aria-hidden="true" className="hidden size-5 shrink-0 group-open:block" />
          </summary>
          <p className="pb-4 text-pretty text-muted-foreground lg:max-w-prose">{answer}</p>
        </details>
      ))}
    </div>
  );
}
