-- Commonplace — Clip Email (macOS Share Action / Quick Action)
--
-- For users who prefer manual curation over the daemon. Select one or more
-- messages in Mail.app, run this as a Quick Action, and each is written to the
-- vault Library as a Commonplace note with the same schema the daemon uses.
--
-- Install: Automator → New → Quick Action → "Workflow receives no input in
-- Mail.app" → add a "Run AppleScript" action → paste this script → save as
-- "Clip to Commonplace". It then appears under Mail ▸ Services and the
-- right-click menu.
--
-- Set LIBRARY_DIR to your vault's engine-owned Library folder.

property LIBRARY_DIR : (POSIX path of (path to home folder)) & "Vault/Library/"

on run
	tell application "Mail"
		set sel to selection
		if sel is {} then
			display notification "No message selected" with title "Commonplace"
			return
		end if
		repeat with msg in sel
			my clipMessage(msg)
		end repeat
	end tell
	display notification ((count of sel) as string) & " email(s) clipped" with title "Commonplace"
end run

on clipMessage(msg)
	tell application "Mail"
		set theSubject to subject of msg
		set theSender to sender of msg
		set theDate to date received of msg
		set theId to message id of msg
		set theBody to content of msg -- plain text; the daemon path does HTML→md
	end tell

	if theSubject is missing value or theSubject is "" then set theSubject to "(no subject)"

	set isoDate to my isoStamp(theDate)
	set senderSlug to my slugify(theSender)
	set subjectSlug to my slugify(theSubject)
	if subjectSlug is "" then set subjectSlug to "no-subject"

	-- Apple Mail deep link: message://%3C<id>%3E
	set cleanId to theId
	if cleanId starts with "<" then set cleanId to text 2 thru -1 of cleanId
	if cleanId ends with ">" then set cleanId to text 1 thru -2 of cleanId
	set msgUrl to "message://%3C" & my urlEncode(cleanId) & "%3E"

	set fm to "---" & linefeed
	set fm to fm & "title: \"" & my yamlEscape(theSubject) & "\"" & linefeed
	set fm to fm & "from: \"" & my yamlEscape(theSender) & "\"" & linefeed
	set fm to fm & "date: \"" & isoDate & "\"" & linefeed
	set fm to fm & "message_url: \"" & msgUrl & "\"" & linefeed
	set fm to fm & "kind: \"email\"" & linefeed
	set fm to fm & "source: \"email\"" & linefeed
	set fm to fm & "tags:" & linefeed
	set fm to fm & "  - sources/email" & linefeed
	set fm to fm & "  - senders/" & senderSlug & linefeed
	set fm to fm & "type: \"source/email\"" & linefeed
	set fm to fm & "---" & linefeed & linefeed
	set noteText to fm & theBody & linefeed

	set fileName to (text 1 thru 10 of isoDate) & "-" & senderSlug & "-" & subjectSlug & ".md"
	set filePath to LIBRARY_DIR & fileName
	my writeFileNoClobber(filePath, noteText)
end clipMessage

-- ISO 8601 stamp in UTC, e.g. 2026-07-07T09:30:00.000Z
on isoStamp(d)
	set {year:y, month:mo, day:dy, hours:h, minutes:mi, seconds:s} to d
	set moN to (mo as integer)
	return my pad(y, 4) & "-" & my pad(moN, 2) & "-" & my pad(dy, 2) & "T" & my pad(h, 2) & ":" & my pad(mi, 2) & ":" & my pad(s, 2) & ".000Z"
end isoStamp

on pad(n, width)
	set s to (n as integer) as string
	repeat while (count of s) < width
		set s to "0" & s
	end repeat
	return s
end pad

on slugify(t)
	set lower to my toLower(t)
	set out to ""
	set lastDash to true
	repeat with c in characters of lower
		set ch to c as string
		if ch is in "abcdefghijklmnopqrstuvwxyz0123456789" then
			set out to out & ch
			set lastDash to false
		else
			if not lastDash then
				set out to out & "-"
				set lastDash to true
			end if
		end if
	end repeat
	if out ends with "-" then set out to text 1 thru -2 of out
	return out
end slugify

on toLower(t)
	set upper to "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
	set lower to "abcdefghijklmnopqrstuvwxyz"
	set out to ""
	repeat with c in characters of t
		set ch to c as string
		set o to offset of ch in upper
		if o > 0 then
			set out to out & (character o of lower)
		else
			set out to out & ch
		end if
	end repeat
	return out
end toLower

on urlEncode(t)
	set out to ""
	repeat with c in characters of t
		set ch to c as string
		if ch is in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_.~" then
			set out to out & ch
		else
			set out to out & "%" & my hex(id of ch)
		end if
	end repeat
	return out
end urlEncode

on hex(n)
	set digits to "0123456789ABCDEF"
	return (character (((n div 16) mod 16) + 1) of digits) & (character ((n mod 16) + 1) of digits)
end hex

on yamlEscape(t)
	set out to ""
	repeat with c in characters of t
		set ch to c as string
		if ch is "\"" then
			set out to out & "\\\""
		else if ch is "\\" then
			set out to out & "\\\\"
		else
			set out to out & ch
		end if
	end repeat
	return out
end yamlEscape

on writeFileNoClobber(p, content)
	set target to p
	set n to 2
	repeat
		try
			set f to POSIX file target
			-- fail if it already exists
			tell application "System Events"
				if exists file target then error "exists"
			end tell
			set fh to open for access f with write permission
			set eof of fh to 0
			write content to fh as «class utf8»
			close access fh
			exit repeat
		on error errMsg
			try
				close access (POSIX file target)
			end try
			if errMsg is "exists" then
				set base to text 1 thru -4 of p -- drop ".md"
				set target to base & "-" & (n as string) & ".md"
				set n to n + 1
			else
				exit repeat
			end if
		end try
	end repeat
end writeFileNoClobber
