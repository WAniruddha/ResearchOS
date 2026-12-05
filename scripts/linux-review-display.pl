#!/usr/bin/env perl
# Own the host window so its title-bar close can be accepted or vetoed by Electron.
use strict;
use warnings;
use IO::Select;
use List::Util qw(min max);
use POSIX qw(WNOHANG);
use Time::HiRes qw(sleep);
use X11::Protocol;
use X11::Auth;

my ($xephyr, $display, $authority) = @ARGV;
my ($number) = ($display // '') =~ /^:([0-9]+)$/;
my @file = defined $authority ? lstat($authority) : ();
unless (defined $number && defined $xephyr && -x $xephyr && @file && -f _ && !-l $authority &&
        $file[4] == $< && ($file[2] & 0077) == 0) {
    print STDERR "Expected Xephyr, a fresh local display and an owner-only private authority file.\n";
    exit 2;
}
my ($auth_type, $cookie) = eval { X11::Auth->new($authority)->get_by_host('localhost', 'Local', $number) };
unless (($auth_type // '') eq 'MIT-MAGIC-COOKIE-1' && length($cookie // '') == 16) {
    print STDERR "The private display needs its own authentication record.\n";
    exit 2;
}
die "The requested review display is already in use" if -e "/tmp/.X11-unix/X$number" || -e "/tmp/.X$number-lock";
# Use xauth's normal display lookup so Xwayland session-wide records work too.
# The host credential is used only for our title-bar window, never on the private display.
my $host_display = $ENV{DISPLAY} // '';
die "Expected a local desktop display" unless $host_display =~ /^(?:unix)?:[0-9]+(?:[.][0-9]+)?$/;
open my $lookup, '-|', 'xauth', '-i', 'list', $host_display or die "Could not read host display authority";
my $host_cookie;
while (my $record = <$lookup>) {
    if (!defined $host_cookie && $record =~ /^\S+\s+MIT-MAGIC-COOKIE-1\s+([a-fA-F0-9]{32})\s*$/) {
        $host_cookie = pack('H*', $1);
    }
}
close $lookup or die "Could not look up the host display";
die "No matching host display credential" unless defined $host_cookie;
my $host = X11::Protocol->new($host_display, ['MIT-MAGIC-COOKIE-1', $host_cookie]);
$host->{event_handler} = 'queue';
my $viewer = $host->new_rsrc;
$host->CreateWindow($viewer, $host->root, 'InputOutput', 'CopyFromParent', 'CopyFromParent', 0, 0, 1280, 800, 0,
    event_mask => $host->pack_event_mask('StructureNotify', 'SubstructureNotify', 'FocusChange'));
$host->ChangeProperty($viewer, $host->atom('WM_NAME'), $host->atom('STRING'), 8, 'Replace', 'ResearchOS');
$host->ChangeProperty($viewer, $host->atom('WM_CLASS'), $host->atom('STRING'), 8, 'Replace', "researchos-r01\0Xephyr\0");
# ICCCM PMinSize, matching the Electron window's supported minimum content size.
$host->ChangeProperty($viewer, $host->atom('WM_NORMAL_HINTS'), $host->atom('WM_SIZE_HINTS'), 32,
    'Replace', pack('L18', 1 << 4, 0, 0, 0, 0, 620, 480, (0) x 11));
my $host_protocols = $host->atom('WM_PROTOCOLS');
my $host_delete = $host->atom('WM_DELETE_WINDOW');
$host->ChangeProperty($viewer, $host_protocols, $host->atom('ATOM'), 32, 'Replace', pack('L', $host_delete));
$host->MapWindow($viewer);
$host->GetGeometry($viewer); # The parent must exist before Xephyr attaches.

my $server = fork // die $!;
if ($server == 0) {
    exec $xephyr, $display, '-parent', "$viewer", '-screen', '1280x800', '-dpi', '96',
        '-resizeable', '-no-host-grab', '-noreset', '-nolisten', 'tcp', '-auth', $authority or die $!;
}
$SIG{INT} = $SIG{TERM} = sub { exit 0 };
$SIG{CHLD} = sub { if ($server && waitpid($server, WNOHANG) > 0) { $server = undef; exit($? ? 1 : 0); } };
END { if ($server) { local $SIG{CHLD} = 'DEFAULT'; kill 'TERM', $server; waitpid($server, 0); } }

my $inner;
{
    local $ENV{XAUTHORITY} = $authority;
    for (1..100) {
        $inner = eval { X11::Protocol->new($display) } if -S '/tmp/.X11-unix/X' . substr($display, 1);
        last if $inner;
        sleep .05;
    }
}
die "The private review display did not become ready" unless $inner;
$inner->{event_handler} = 'queue';
my $root = $inner->root;
my $class = $inner->atom('WM_CLASS');
my $window_type = $inner->atom('_NET_WM_WINDOW_TYPE');
my $dialog_type = $inner->atom('_NET_WM_WINDOW_TYPE_DIALOG');
my $protocols = $inner->atom('WM_PROTOCOLS');
my $delete = $inner->atom('WM_DELETE_WINDOW');
$inner->ChangeWindowAttributes($root, event_mask => $inner->pack_event_mask('StructureNotify', 'SubstructureNotify'));
my $app;
my %dialogs;

sub fit_app {
    return unless defined $app;
    my %bounds = $inner->GetGeometry($root);
    $inner->robust_req('ConfigureWindow', $app, x => 0, y => 0, width => $bounds{width}, height => $bounds{height});
}
sub fit_dialog {
    my ($id) = @_;
    my ($reply) = $inner->robust_req('GetGeometry', $id);
    return unless ref($reply) eq 'ARRAY';
    my %current = @$reply;
    my %screen = $inner->GetGeometry($root);
    my $border = 2 * $current{border_width};
    my $width = max(1, min($current{width}, $screen{width} - $border));
    my $height = max(1, min($current{height}, $screen{height} - $border));
    my $x = max(0, min($current{x}, $screen{width} - $width - $border));
    my $y = max(0, min($current{y}, $screen{height} - $height - $border));
    return if $x == $current{x} && $y == $current{y} && $width == $current{width} && $height == $current{height};
    $inner->robust_req('ConfigureWindow', $id, x => $x, y => $y, width => $width, height => $height);
}
sub window_mapped {
    my ($id) = @_;
    my ($types) = $inner->robust_req('GetProperty', $id, $window_type, $inner->atom('ATOM'), 0, 32, 0);
    if (ref($types) eq 'ARRAY' && grep { $_ == $dialog_type } unpack('L*', $types->[0] // '')) {
        $dialogs{$id} = 1;
        fit_dialog($id);
        return;
    }
    my ($reply) = $inner->robust_req('GetProperty', $id, $class, 'AnyPropertyType', 0, 64, 0);
    return unless ref($reply) eq 'ARRAY' && lc($reply->[0] // '') eq "researchos\0researchos\0";
    $app = $id;
    $host->MapWindow($viewer);
    fit_app();
}
sub fit_display {
    my %bounds = $host->GetGeometry($viewer);
    my (undef, undef, @children) = $host->QueryTree($viewer);
    for my $child (@children) {
        $host->robust_req('ConfigureWindow', $child, x => 0, y => 0, width => $bounds{width}, height => $bounds{height});
    }
}
sub focus_display {
    my ($focus) = $host->GetInputFocus;
    return unless $focus eq $viewer;
    my (undef, undef, @children) = $host->QueryTree($viewer);
    $host->robust_req('SetInputFocus', $children[0], 'Parent', 'CurrentTime') if @children;
}
sub host_event {
    my (%e) = @_;
    if ($e{name} eq 'ConfigureNotify' && $e{window} == $viewer) { fit_display(); }
    if ($e{name} eq 'MapNotify' && $e{window} != $viewer) { fit_display(); focus_display(); }
    if ($e{name} eq 'FocusIn' && $e{event} == $viewer) { focus_display(); }
    return unless $e{name} eq 'ClientMessage' && $e{window} == $viewer && $e{type} == $host_protocols
        && $e{format} == 32 && unpack('L', $e{data}) == $host_delete;
    if (defined $app) {
        my $message = $inner->pack_event(name => 'ClientMessage', window => $app, type => $protocols,
            format => 32, data => pack('L5', $delete, 0, 0, 0, 0));
        $inner->robust_req('SendEvent', $app, 0, 0, $message);
    } else { $host->UnmapWindow($viewer); }
}
sub inner_event {
    my (%e) = @_;
    my $window = $e{window};
    if ($e{name} eq 'MapNotify' && !$e{override_redirect}) { window_mapped($window); }
    if ($e{name} eq 'ConfigureNotify') {
        if ($window == $root) {
            fit_app();
            fit_dialog($_) for keys %dialogs;
        } elsif ($dialogs{$window}) { fit_dialog($window); }
    }
    if ($e{name} eq 'UnmapNotify' || $e{name} eq 'DestroyNotify') { delete $dialogs{$window}; }
    if ($e{name} eq 'DestroyNotify' && defined $app && $e{window} == $app) {
        $app = undef;
        $host->UnmapWindow($viewer); # Electron owns its final storage flush and process shutdown.
    }
}

my (undef, undef, @existing) = $inner->QueryTree($root);
window_mapped($_) for @existing;
fit_display();
my %connections = map { fileno($_->{connection}->fh) => $_ } ($host, $inner);
my $inputs = IO::Select->new(map { $_->{connection}->fh } ($host, $inner));
while (1) {
    my $handled = 0;
    while (my %e = $host->dequeue_event) { host_event(%e); $handled = 1; }
    while (my %e = $inner->dequeue_event) { inner_event(%e); $handled = 1; }
    $host->flush; $inner->flush;
    next if $handled;
    for my $ready ($inputs->can_read) { $connections{fileno($ready)}->handle_input; }
}
