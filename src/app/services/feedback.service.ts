import { Injectable, inject } from '@angular/core';
import { Api } from '../api/api';
import { sendFeedback } from '../api/fn/feedback/send-feedback';
import { SendFeedbackRequest } from '../api/models/send-feedback-request';

export {
  FEEDBACK_DESCRIPTION_MAX_LENGTH,
  FEEDBACK_TITLE_MAX_LENGTH,
  feedbackPage,
} from './feedback-page';

@Injectable({ providedIn: 'root' })
export class FeedbackService {
  private readonly api = inject(Api);

  send(request: SendFeedbackRequest): Promise<void> {
    return this.api.invoke(sendFeedback, { body: request });
  }
}
