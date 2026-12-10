function SubtitleCoreTests() as object
    failures = []
    contents = Chr(65279) + "1" + Chr(13) + Chr(10) + "00:00:00,000 --> 00:00:02,500" + Chr(13) + Chr(10) + "First" + Chr(13) + Chr(10) + "Second" + Chr(10) + Chr(10) + "2" + Chr(10) + "00:00:02,500 --> 00:00:03,000" + Chr(10) + "<i>Next</i>" + Chr(10) + Chr(10) + "3" + Chr(10) + "00:00:05,000 --> 00:00:06,000" + Chr(10) + "After gap"
    cues = SubtitleParseSrt(contents)
    SubtitleAssert(cues.Count() = 3, "BOM, CRLF and final block", failures)
    SubtitleAssert(cues[0].text = "First" + Chr(10) + "Second", "explicit line breaks", failures)
    SubtitleAssert(cues[1].text = "Next", "SRT markup stripped", failures)
    SubtitleAssert(SubtitleActiveIndex(cues, 0) = 0, "first frame", failures)
    SubtitleAssert(SubtitleActiveIndex(cues, 2.499) = 0, "fractional timing", failures)
    SubtitleAssert(SubtitleActiveIndex(cues, 2.5) = 1, "exclusive end at adjoining cue", failures)
    SubtitleAssert(SubtitleActiveIndex(cues, 3) = -1, "gap clears cue", failures)
    SubtitleAssert(SubtitleActiveIndex(cues, 5.5) = 2, "forward seek", failures)
    SubtitleAssert(SubtitleActiveIndex(cues, 1) = 0, "backward seek", failures)
    SubtitleAssert(SubtitleStepIndex(cues, 3.5, 1) = 2, "step forward from gap", failures)
    SubtitleAssert(SubtitleStepIndex(cues, 2.5, -1) = 0, "step backward from cue", failures)
    SubtitleAssert(SubtitleTimestamp("01:02:03,456") > 3723.45, "hours and milliseconds", failures)
    SubtitleAssert(SubtitleTimestamp("00:61:00,000") = -1, "invalid timestamp", failures)
    SubtitleAssert(SubtitleParseSrt("1" + Chr(10) + "00:00:02,000 --> 00:00:01,000" + Chr(10) + "Invalid").Count() = 0, "invalid interval rejected", failures)
    return { passed: 14 - failures.Count(), failed: failures.Count(), failures: failures }
end function

sub SubtitleAssert(condition as boolean, name as string, failures as object)
    if not condition then failures.Push(name)
end sub

function SubtitleLayoutTests(font as object) as object
    failures = []
    metrics = { font: font, widths: invalid }
    paragraphs = SubtitleWrap("First line" + Chr(10) + "Second line", metrics, 0, 1536)
    SubtitleAssert(paragraphs.Count() = 2, "explicit paragraphs preserved", failures)
    longText = "A long sentence with enough words to wrap across a narrow caption area."
    wrapped = SubtitleWrap(longText, metrics, 0, 300)
    SubtitleAssert(wrapped.Count() > 1, "long sentence wraps", failures)
    SubtitleAssert(wrapped.Join(" ") = longText, "wrapping preserves words", failures)
    fits = true
    for each line in wrapped
        if SubtitleWidth(line, metrics, 0) > 300 then fits = false
    end for
    SubtitleAssert(fits, "every wrapped line fits", failures)
    token = "SupercalifragilisticexpialidociousSupercalifragilisticexpialidocious"
    broken = SubtitleWrap(token, metrics, 2, 250)
    SubtitleAssert(broken.Join("") = token, "long word loses no characters", failures)
    fits = true
    for each line in broken
        if SubtitleWidth(line, metrics, 2) > 250 then fits = false
    end for
    SubtitleAssert(fits, "tracked long word fits", failures)
    for each character in ["B", "b", "I", "i", "W", "w"]
        actual = SubtitleWidth(character, metrics, 0)
        expected = font.GetOneLineWidth(character, 100000) / 2.0
        SubtitleAssert(actual = expected, "case-sensitive width: " + character, failures)
    end for
    return { passed: 12 - failures.Count(), failed: failures.Count(), failures: failures }
end function
