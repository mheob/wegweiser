import { Injectable } from '@angular/core';

/**
 * Keeps the invitation token in memory for the visit. The invitation page takes the token out of
 * the address so it stays out of the history; without this a person who opens the help from the
 * page and comes back would find the page without it. Nothing is stored on the device.
 */
@Injectable({ providedIn: 'root' })
export class InvitationToken {
	public value: string | null = null;
}
