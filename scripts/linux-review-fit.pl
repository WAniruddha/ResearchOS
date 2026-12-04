#!/usr/bin/env perl
# Fit the app to its private X screen. The host window manager owns the outer window.
use strict;
use warnings;
use X11::Protocol;

my ($display) = @ARGV;
die "Pass the private review display" unless defined $display && $display =~ /^:[0-9]+$/;
my $x = X11::Protocol->new($display);
my $root = $x->root;
my $class_atom = $x->atom('WM_CLASS');
$x->{event_handler} = 'queue';
$x->ChangeWindowAttributes($root, event_mask => $x->pack_event_mask('StructureNotify', 'SubstructureNotify'));

sub fit_researchos {
    my %bounds = $x->GetGeometry($root);
    my (undef, undef, @windows) = $x->QueryTree($root);
    for my $window (@windows) {
        # Transient windows can disappear between the tree and property requests.
        my ($reply) = $x->robust_req('GetProperty', $window, $class_atom, 'AnyPropertyType', 0, 64, 0);
        next unless ref($reply) eq 'ARRAY' && lc($reply->[0] // '') eq "researchos\0researchos\0";
        $x->robust_req('ConfigureWindow', $window, x => 0, y => 0, width => $bounds{width}, height => $bounds{height});
    }
}

fit_researchos();
while (1) {
    my %event = $x->next_event;
    fit_researchos() if $event{name} eq 'MapNotify'
        || ($event{name} eq 'ConfigureNotify' && $event{window} == $root);
}
