import { Injectable } from '@angular/core';
import { AvatarCrop } from '../models/avatar-crop';
import { prepareAvatarImage } from './avatar-image';

// Framework-free (`avatar-image.ts`), so React's profile page prepares the same picture.
export {
  ACCEPTED_AVATAR_ACCEPT,
  ACCEPTED_AVATAR_TYPES,
  isAcceptedAvatarType,
  UnreadableImageError,
  UnsupportedImageTypeError,
} from './avatar-image';

/** Angular's way in to `prepareAvatarImage`, whose comment says what the picture becomes. */
@Injectable({ providedIn: 'root' })
export class AvatarImageService {
  prepare(file: File, crop?: AvatarCrop): Promise<Blob> {
    return prepareAvatarImage(file, crop);
  }
}
