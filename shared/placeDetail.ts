// A place's detail page, the "all food nearby" search, and what people can tell us about a place.
// Makan places (Isnaad's checked data, mostly Addis Ababa) take reports to Makan's reviewers.
// OpenStreetMap places (everywhere else, and all food) take votes kept here.

export type PlaceSource = 'makan' | 'osm'
export type PlaceDetailKind = 'mosque' | 'food'

/** Makan's halal level for a food place (set by Makan's reviewers, not by this app). */
export type HalalLevel = 'certified' | 'fully-halal' | 'partly-halal' | 'no-meat' | 'unknown'

/** Votes that hide an OpenStreetMap place: this many "not halal" (more than "halal"), or "not here". */
export const HIDE_AFTER_VOTES = 5

export interface PlaceVotes {
  halal: number
  notHalal: number
  gone: number
}

export type HalalAnswer = 'halal' | 'not_halal'

export interface MyPlaceVote {
  halal: HalalAnswer | null
  gone: boolean
}

export function hiddenByVotes(votes: PlaceVotes, kind: PlaceDetailKind): boolean {
  if (votes.gone >= HIDE_AFTER_VOTES) return true
  return kind === 'food' && votes.notHalal >= HIDE_AFTER_VOTES && votes.notHalal > votes.halal
}

/** A café, restaurant or other food place from OpenStreetMap. Its halal status is not checked. */
export interface FoodPlace {
  osmId: string
  name: string
  lat: number
  lon: number
  address?: string
  cuisine?: string
  distanceKm: number
  votes: PlaceVotes
}

export interface AllFoodResponse {
  places: FoodPlace[]
}

export type DayHours = { closed: true } | { closed: false; open: string; close: string }

export type PlaceHours =
  | { mode: 'same-every-day'; open: string; close: string }
  | { mode: 'by-day'; days: Partial<Record<string, DayHours>> }
  /** OpenStreetMap's opening_hours, shown as written. */
  | { mode: 'text'; text: string }

export interface PlacePhoto {
  url: string
  thumbUrl: string
  alt?: string
  credit?: string
}

export interface PlaceFact {
  code: string
  yes: boolean
}

/** Enough to open a place's detail page from a list. */
export interface PlaceRef {
  source: PlaceSource
  id: string
  name: string
  distanceKm?: number
}

export interface PlaceDetail {
  source: PlaceSource
  /** Makan: the place id. OpenStreetMap: "node/123", "way/45". */
  id: string
  kind: PlaceDetailKind
  name: string
  nameLocal?: string
  lat: number
  lon: number
  address?: string
  landmark?: string
  phone?: string
  website?: string
  whatsapp?: string
  telegram?: string
  description?: string
  cuisine?: string
  hours?: PlaceHours
  photos: PlacePhoto[]
  halalLevel?: HalalLevel
  halalNote?: string
  verified?: boolean
  lastVerifiedAt?: string
  facts: PlaceFact[]
  /** OpenStreetMap only. */
  votes?: PlaceVotes
  myVote?: MyPlaceVote
  /** OpenStreetMap only: where anyone can fix the map. */
  editUrl?: string
}

/** What a user can report about a Makan place; Makan's reviewers decide what changes. */
export type PlaceReportIssue = 'name' | 'photo' | 'gone' | 'closed' | 'location' | 'halal' | 'other'

export interface PlaceReportRequest {
  placeId: string
  issue: PlaceReportIssue
  /** With issue "name": the right name. */
  name?: string
  details?: string
}

export interface PlaceConfirmRequest {
  placeId: string
  answer: HalalAnswer
}

export interface PlaceVoteRequest {
  osmId: string
  halal?: HalalAnswer | null
  gone?: boolean
}

export const OSM_ID_RE = /^(node|way|relation)\/\d{1,12}$/
export const MAKAN_ID_RE = /^[A-Za-z0-9_-]{1,120}$/
