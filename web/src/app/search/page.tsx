import { Suspense } from "react";
import { FilingSearch } from "@/components/FilingSearch";
import { loadQuestionDetail, loadQuestions } from "@/lib/data";

export default function SearchPage() {
  const questions = loadQuestions();
  const initialDetail =
    questions.length > 0 ? loadQuestionDetail(questions[0].i) : undefined;
  return (
    <Suspense>
      <FilingSearch questions={questions} initialDetail={initialDetail} />
    </Suspense>
  );
}
