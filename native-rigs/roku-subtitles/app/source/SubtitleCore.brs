function SubtitleTimestamp(value as string) as double
    value = value.Trim()
    if not CreateObject("roRegex", "^[0-9]+:[0-9]{2}:[0-9]{2}[,.][0-9]{3}$", "").IsMatch(value) then return -1
    parts = value.Replace(",", ".").Split(":")
    minutes = Val(parts[1])
    seconds = Val(parts[2])
    if minutes >= 60 or seconds >= 60 then return -1
    return Val(parts[0]) * 3600.0 + minutes * 60.0 + seconds
end function

function SubtitleParseSrt(contents as string) as object
    cues = []
    contents = contents.Replace(Chr(65279), "").Replace(Chr(13), "")
    lines = contents.Split(Chr(10))
    cue = invalid
    tags = CreateObject("roRegex", "<[^>]*>", "")
    for each line in lines
        if Instr(1, line, "-->") > 0
            if cue <> invalid and cue.text <> "" then cues.Push(cue)
            cue = invalid
            times = line.Split("-->")
            if times.Count() = 2
                startTime = SubtitleTimestamp(times[0])
                endTime = SubtitleTimestamp(times[1].Trim().Split(" ")[0])
                if startTime >= 0 and endTime > startTime
                    cue = { startTime: startTime, endTime: endTime, text: "" }
                end if
            end if
        else if line.Trim() = ""
            if cue <> invalid and cue.text <> "" then cues.Push(cue)
            cue = invalid
        else if cue <> invalid
            if cue.text <> "" then cue.text += Chr(10)
            cue.text += tags.ReplaceAll(line.Trim(), "")
        end if
    end for
    if cue <> invalid and cue.text <> "" then cues.Push(cue)
    cues.SortBy("startTime")
    for i = 0 to cues.Count() - 1
        cues[i].id = i.ToStr()
    end for
    return cues
end function

function SubtitleActiveIndex(cues as object, position as double) as integer
    for i = cues.Count() - 1 to 0 step -1
        if position >= cues[i].startTime and position < cues[i].endTime then return i
    end for
    return -1
end function

function SubtitleStepIndex(cues as object, position as double, direction as integer) as integer
    if direction > 0
        for i = 0 to cues.Count() - 1
            if cues[i].startTime > position + 0.15 then return i
        end for
        return cues.Count() - 1
    end if
    for i = cues.Count() - 1 to 0 step -1
        if cues[i].startTime < position - 0.15 then return i
    end for
    return 0
end function

function SubtitleWidth(text as string, metrics as object, spacing as float) as float
    if text = "" then return 0
    if metrics.widths = invalid
        metrics.widths = {}
        metrics.widths.SetModeCaseSensitive()
    end if
    if not metrics.widths.DoesExist(text)
        metrics.widths[text] = metrics.font.GetOneLineWidth(text, 100000) / 2.0
    end if
    return metrics.widths[text] + (Len(text) - 1) * spacing
end function

function SubtitleGlyphPositions(text as string, metrics as object, spacing as float) as object
    positions = []
    for i = 1 to Len(text)
        character = Mid(text, i, 1)
        advance = SubtitleWidth(Left(text, i), metrics, spacing) - SubtitleWidth(character, metrics, 0)
        positions.Push({ character: character, x: Int(advance * 2) })
    end for
    return positions
end function

function SubtitleWrap(text as string, metrics as object, spacing as float, maxWidth as integer) as object
    output = []
    for each paragraph in text.Split(Chr(10))
        remaining = paragraph.Trim()
        if remaining = "" then output.Push("")
        while remaining <> ""
            if SubtitleWidth(remaining, metrics, spacing) <= maxWidth
                output.Push(remaining)
                remaining = ""
            else
                low = 1
                high = Len(remaining)
                fits = 1
                while low <= high
                    middle = Int((low + high) / 2)
                    if SubtitleWidth(Left(remaining, middle), metrics, spacing) <= maxWidth
                        fits = middle
                        low = middle + 1
                    else
                        high = middle - 1
                    end if
                end while
                cut = fits
                for i = fits to 2 step -1
                    if Mid(remaining, i, 1) = " "
                        cut = i
                        exit for
                    end if
                end for
                output.Push(Left(remaining, cut).Trim())
                remaining = Mid(remaining, cut + 1).Trim()
            end if
        end while
    end for
    return output
end function

function SubtitleClamp(value as float, low as float, high as float) as float
    if value < low then return low
    if value > high then return high
    return value
end function
