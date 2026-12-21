import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Lets pages hear about content changes made elsewhere. Pages are kept alive
 * between visits (see CustomRouteReuseStrategy), so without this a new post
 * wouldn't show on the profile or feed until a full reload.
 */
@Injectable({ providedIn: 'root' })
export class FeedEventsService {
  /** A flurr was created (any type). */
  readonly flurrCreated = new Subject<{ type: 'flurr' | 'space'; spaceId?: string }>();
  /** A flurr was deleted. */
  readonly flurrDeleted = new Subject<string>();
  /** A flurr's text or journey was edited. */
  readonly flurrUpdated = new Subject<{ id: string; content: string; journeyId: string | null; visibility?: string }>();
  /** Journeys were created, renamed or deleted. */
  readonly journeysChanged = new Subject<void>();
  /** A profile or space was edited (name, bio, images). */
  readonly profileUpdated = new Subject<{ userId?: string; spaceId?: string }>();
}
