export interface IAnswerSource {
  ref: number;
  pageId: string;
  spaceId: string;
  title: string | null;
  slugId: string | null;
}

export interface IAskResult {
  answer: string;
  sources: IAnswerSource[];
  chatId: string | null;
}
