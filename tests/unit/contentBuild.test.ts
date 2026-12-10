import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { validateAndBuildContent } from '../../scripts/build-content'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tazkiyah-content-'))
  tempDirs.push(dir)
  return dir
}

function writeJson(path: string, data: unknown): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, JSON.stringify(data), 'utf8')
}

function seedMinimalFixture(contentDir: string): void {
  writeJson(join(contentDir, 'version.json'), { version: '2026.12.09' })
  writeJson(join(contentDir, 'learn', 'keys', 'answers.json'), { q1: 'a' })
  writeJson(join(contentDir, 'learn', 'sources', 'learn_more.json'), { q1: ['p1'] })

  for (const lang of ['en', 'am', 'ar']) {
    writeJson(join(contentDir, 'learn', lang, 'chapters.json'), {
      reviewPassRatio: 0.7,
      chapters: [
        {
          id: 'f00',
          month: null,
          title: `Foundations ${lang}`,
          theme: 'Theme',
          lessonIds: ['f00_l1'],
          reviewQuestionIds: ['q1'],
        },
      ],
    })
    writeJson(join(contentDir, 'learn', lang, 'lessons', 'f00_l1.json'), {
      id: 'f00_l1',
      chapter: 'f00',
      title: `Lesson ${lang}`,
      steps: [
        { type: 'read', title: 'Read', body: 'Body', arabic: null },
        { type: 'choose', questionId: 'q1' },
      ],
    })
    writeJson(join(contentDir, 'learn', lang, 'questions', 'f00.json'), [
      {
        id: 'q1',
        type: 'choose',
        prompt: 'Prompt?',
        options: [
          { id: 'a', text: 'Option A' },
          { id: 'b', text: 'Option B' },
        ],
        explanation: 'Because.',
        source: 'Source',
      },
    ])
  }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('scripts/build-content', () => {
  it('copies public content without keys and generates worker answers', () => {
    const root = makeTempDir()
    const contentDir = join(root, 'content')
    const publicOutDir = join(root, 'public', 'content')
    const workerFile = join(root, 'worker', 'generated', 'answers.ts')

    seedMinimalFixture(contentDir)

    const result = validateAndBuildContent({
      contentDir,
      publicOutDir,
      workerGeneratedFile: workerFile,
      validateQuran: false,
    })

    expect(result.chapterCount).toBe(1)
    expect(result.lessonCount).toBe(1)
    expect(result.questionCount).toBe(1)
    expect(existsSync(join(publicOutDir, 'version.json'))).toBe(true)
    expect(existsSync(join(publicOutDir, 'learn', 'en', 'chapters.json'))).toBe(true)
    expect(existsSync(join(publicOutDir, 'learn', 'keys'))).toBe(false)
    expect(existsSync(join(publicOutDir, 'learn', 'sources'))).toBe(false)
    expect(readFileSync(workerFile, 'utf8')).toContain('"q1":"a"')
  })

  it('fails when a lesson references a missing question', () => {
    const root = makeTempDir()
    const contentDir = join(root, 'content')
    seedMinimalFixture(contentDir)

    writeJson(join(contentDir, 'learn', 'en', 'lessons', 'f00_l1.json'), {
      id: 'f00_l1',
      chapter: 'f00',
      title: 'Lesson en',
      steps: [{ type: 'choose', questionId: 'missing_q' }],
    })

    expect(() =>
      validateAndBuildContent({
        contentDir,
        checkOnly: true,
        validateQuran: false,
      }),
    ).toThrow(/missing question/i)
  })

  it('fails when an answer key is not a valid option id', () => {
    const root = makeTempDir()
    const contentDir = join(root, 'content')
    seedMinimalFixture(contentDir)

    writeJson(join(contentDir, 'learn', 'keys', 'answers.json'), { q1: 'z' })

    expect(() =>
      validateAndBuildContent({
        contentDir,
        checkOnly: true,
        validateQuran: false,
      }),
    ).toThrow(/not one of its option ids/i)
  })
})
